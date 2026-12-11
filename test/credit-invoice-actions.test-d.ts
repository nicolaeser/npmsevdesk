import { expectTypeOf } from "vitest";
import { expectRejectedCall } from "./type-assertions.js";
import type {
  CreditNoteDeleteResult,
  CreditNotePrintResult,
  InvoicePartiallyPaidResult,
  SevdeskClient
} from "../src/index.js";

declare const client: SevdeskClient;

async function documentActions(): Promise<void> {
  const payment: InvoicePartiallyPaidResult = await client.invoices.isPartiallyPaid("12");
  const partial: boolean = payment.data;
  const print: CreditNotePrintResult = await client.creditNotes.sendByPrinting(8, { confirm: true });
  const kind: "pdf" = print.data.kind;
  const content: string = print.data.pdf;
  const deletion: CreditNoteDeleteResult = await client.bundles.creditNotes.delete("9", {
    confirm: true
  });
  const operation: "deletecreditNote" = deletion.operationId;
  void [partial, kind, content, operation];

  expectRejectedCall(client.invoices.isPartiallyPaid, "example");
  expectRejectedCall(client.creditNotes.delete, 9);
  expectRejectedCall(client.creditNotes.sendByPrinting, 8, { confirm: false });
  expectTypeOf(client.creditNotes.sendByPrinting).parameter(1).not.toHaveProperty("getAsPdf");
  expectTypeOf(print.data).not.toHaveProperty("pages");
}

void documentActions;
