import {
  CheckAccountTransactionStatus,
  InvoiceType,
  SevdeskNotFoundError,
  createSevdeskClient,
  fileEnvelopeBytes,
  normalizeCheckAccountStatus,
  normalizeTransactionStatus,
  refs,
  type SevdeskClient,
  type SevdeskIdInput
} from "npmsevdesk";

const apiToken = process.env.SEVDESK_API_TOKEN;
if (!apiToken) {
  throw new Error("Set SEVDESK_API_TOKEN before running this example.");
}

const client = createSevdeskClient({ apiToken });

try {
  // Load a small page from each collection to find records in this tenant.
  const [accounts, transactions, tags, templates] = await Promise.all([
    client.checkAccounts.list({ limit: 5, countAll: true }),
    client.transactions.list({
      limit: 5,
      countAll: true,
      embed: ["checkAccount"],
      status: CheckAccountTransactionStatus.CREATED
    }),
    client.tags.list({ limit: 5, countAll: true }),
    client.textTemplates.list({ limit: 5, countAll: true, objectType: "RE" })
  ]);
  // These two resources retain the wire status on each row.
  const account = accounts.data[0];
  const transaction = transactions.data[0];
  if (account?.status !== undefined) console.log(normalizeCheckAccountStatus(account.status));
  if (transaction?.status !== undefined) console.log(normalizeTransactionStatus(transaction.status));
  console.log(transaction?.amount, transactions.pagination);
  console.log(tags.data[0]?.name, templates.data[0]?.name);

  const firstAccountId = Number(accounts.data[0]?.id);
  if (Number.isSafeInteger(firstAccountId) && firstAccountId > 0) {
    const balance = await client.checkAccounts.balanceAt(firstAccountId, new Date());
    console.log(balance.data);
  }

  // A date without a time covers the whole German calendar day.
  const december = { startDate: "2026-12-01", endDate: "2026-12-31" };
  const invoices = await client.exports.invoices({
    limit: 50,
    filter: { ...december, invoiceTypes: [InvoiceType.NORMAL] }
  });
  console.log(invoices.data.filename, invoices.data.mimeType);

  // The ZIP holds the original files. Without a match it contains only readme.txt.
  const receipts = await client.exports.voucherZip({ filter: december });
  console.log(receipts.data.filename, fileEnvelopeBytes(receipts.data).byteLength);

  // The PDF report uses the view "all" unless you set another one.
  const report = await client.reports.vouchers({ filter: december });
  console.log(report.data.filename);

  // Use test IDs here. This changes two drafts and adds a temporary tag.
  if (process.env.SEVDESK_ALLOW_DOCUMENT_WRITES === "true") {
    const creditNoteId = 8;
    const voucherId = 5;
    await client.creditNotes.update(creditNoteId, { header: "Draft credit note" });
    await client.vouchers.update(voucherId, { description: "Draft voucher" });
    const createdTag = await client.tags.create({
      name: "Follow-up",
      object: refs.invoice(42)
    });
    const createdTagId = Number(createdTag.data.tag?.id);
    if (Number.isSafeInteger(createdTagId) && createdTagId > 0) {
      await client.tags.delete(createdTagId, { confirm: true });
    }
  }
} finally {
  client.dispose();
}

// Read either the documented array or a single DATEV progress state.
export async function exportProgress(sdk: SevdeskClient, hash: string) {
  const { data } = await sdk.exports.progress(hash);
  return Array.isArray(data) ? data : data === undefined ? [] : [data];
}

// Start one DATEV job. Do not repeat this call, because every call creates another job.
export async function startDatevExport(sdk: SevdeskClient, sevClientId: SevdeskIdInput) {
  // sevdesk rejects the job with a 500 response while either number is missing.
  const { data: config } = await sdk.exports.getConfig(sevClientId);
  if (!config.accountantNumber || !config.accountantClientNumber) {
    throw new Error("Set the accountant and client number with exports.updateConfig first.");
  }
  const job = await sdk.exports.datevCsv({
    startDate: "2026-12-01",
    endDate: "2026-12-31",
    scope: "EXTCD",
    enshrineDocuments: false
  });
  if (!job.data) throw new Error("sevdesk returned no job ID.");
  const { data: hash } = await sdk.exports.downloadHash(job.data);
  return { jobId: job.data, progressHash: hash.progressHash };
}

// Call this again later while it returns undefined. sevdesk answers 404 until the file is ready.
export async function datevDownloadLink(sdk: SevdeskClient, jobId: string) {
  try {
    return (await sdk.exports.jobDownloadInfo(jobId)).data.link;
  } catch (error) {
    if (error instanceof SevdeskNotFoundError) return undefined;
    throw error;
  }
}
