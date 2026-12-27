import {
  CheckAccountTransactionStatus,
  InvoiceType,
  createSevdeskClient,
  normalizeCheckAccountStatus,
  normalizeTransactionStatus,
  refs,
  type SevdeskClient,
  type SevdeskTimestamp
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

  // Use the same invoice type for the export and the CSV report.
  const invoices = await client.exports.invoices({
    limit: 50,
    filter: { invoiceTypes: [InvoiceType.NORMAL] }
  });
  console.log(invoices.data.filename, invoices.data.mimeType);

  const report = await client.reports.invoices({
    view: "csv",
    filter: { invoiceTypes: [InvoiceType.NORMAL] }
  });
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

// Use exports.datevCsv for new integrations that can run asynchronously.
export function legacyDatevDownload(
  sdk: SevdeskClient,
  startDate: SevdeskTimestamp,
  endDate: SevdeskTimestamp
) {
  return sdk.exports.legacyDatevCsv({ startDate, endDate, scope: "EXTCD", download: true });
}
