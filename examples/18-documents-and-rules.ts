import {
  createSevdeskClient,
  fileEnvelopeBytes,
  refs,
  type SevdeskClient,
  type SevdeskIdInput
} from "npmsevdesk";

const apiToken = process.env.SEVDESK_API_TOKEN;
if (!apiToken) throw new Error("Set SEVDESK_API_TOKEN before running this example.");

const client = createSevdeskClient({ apiToken });
try {
  // Set a contact ID to limit the document list to that contact.
  const contactId = process.env.SEVDESK_CONTACT_ID;
  const documents = await client.documents.list({
    ...(contactId ? { contact: refs.contact(Number(contactId)) } : {}),
    limit: 25,
    countAll: true,
    embed: ["baseObject"]
  });
  const rules = await client.privateTransactionRules.list({ limit: 25, countAll: true });
  console.log(documents.pagination, rules.pagination);
} finally {
  client.dispose();
}

// Load the file attached to one voucher. A voucher without a file raises an error.
export async function receiptFile(client: SevdeskClient, voucherId: SevdeskIdInput) {
  const { data } = await client.vouchers.downloadDocument(voucherId);
  return { filename: data.filename, bytes: fileEnvelopeBytes(data) };
}

// Use the document ID instead if you already have it, for example from voucher.document.
export async function documentFile(client: SevdeskClient, documentId: SevdeskIdInput) {
  return fileEnvelopeBytes((await client.documents.download(documentId)).data);
}

// Both fields must contain the supplied text. Matching is case-sensitive.
export async function createRule(
  client: SevdeskClient,
  paymentPurpose: string,
  counterpartName: string
) {
  return client.privateTransactionRules.create({ paymentPurpose, counterpartName });
}

// Pass the rule ID and explicit confirmation to remove it.
export async function deleteRule(
  client: SevdeskClient,
  ruleId: SevdeskIdInput,
  options: { confirm: true }
) {
  return client.privateTransactionRules.delete(ruleId, options);
}
