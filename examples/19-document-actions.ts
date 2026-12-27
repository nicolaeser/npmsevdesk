import {
  BookingType,
  createSevdeskClient,
  refs,
  type SevdeskClient,
  type SevdeskIdInput
} from "npmsevdesk";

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

// Book a voucher with the bank transaction that paid it. This changes the voucher.
export async function bookVoucherFromTransaction(
  client: SevdeskClient,
  voucherId: SevdeskIdInput,
  transactionId: SevdeskIdInput,
  checkAccountId: SevdeskIdInput,
  date: string
) {
  const { data: transaction } = await client.transactions.get(transactionId);
  if (transaction.amount === undefined) throw new Error("The transaction has no amount.");
  // Keep the sign. An expense of 119 is paid by a transaction of -119.
  return client.vouchers.book(voucherId, {
    amount: transaction.amount,
    date,
    type: BookingType.PARTIAL,
    checkAccount: refs.checkAccount(checkAccountId),
    checkAccountTransaction: refs.checkAccountTransaction(transactionId)
  });
}
