import { createSevdeskClient, type SevdeskClient, type SevdeskIdInput } from "npmsevdesk";

const apiToken = process.env.SEVDESK_API_TOKEN;
const invoiceId = process.env.SEVDESK_INVOICE_ID;
if (!apiToken || !invoiceId || !/^[1-9]\d*$/.test(invoiceId)) {
  throw new Error("Set SEVDESK_API_TOKEN and a positive SEVDESK_INVOICE_ID.");
}

const client = createSevdeskClient({ apiToken });
try {
  // Both unpaid and fully paid invoices return false here.
  const payment = await client.invoices.isPartiallyPaid(Number(invoiceId));
  console.log({ partiallyPaid: payment.data });
} finally {
  client.dispose();
}

// Printing marks the credit note as sent. Use getPdf for a copy only.
export async function printCreditNote(
  client: SevdeskClient,
  creditNoteId: SevdeskIdInput,
  options: { confirm: true }
) {
  const printed = await client.creditNotes.sendByPrinting(creditNoteId, options);
  return printed.data.pdf;
}

// Deletion requires a draft and explicit confirmation.
export async function deleteDraftCreditNote(
  client: SevdeskClient,
  creditNoteId: SevdeskIdInput,
  options: { confirm: true }
) {
  return client.creditNotes.delete(creditNoteId, options);
}
