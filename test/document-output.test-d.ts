import { expectTypeOf } from "vitest";
import { expectRejectedCall } from "./type-assertions.js";
import type { DocumentPdfOptions, SevdeskClient } from "../src/index.js";

declare const client: SevdeskClient;

expectRejectedCall(client.orders.getPdf, 1);
void client.orders.getPdf(1, { confirmCommit: true });
void client.orders.getPdf(1, { confirmCommit: true, download: true });
void client.invoices.getPdf(1, { download: true });
void client.creditNotes.getPdf(1, { download: false });
expectTypeOf<DocumentPdfOptions["download"]>().toEqualTypeOf<boolean | undefined>();

expectRejectedCall(client.invoices.resetToOpen, 1);
void client.invoices.resetToOpen(1, { confirmUnlinkTransactions: true });

async function correlatedRenderResults(): Promise<void> {
  const pdf = await client.invoices.render(1, { forceReload: true });
  const pdfKind: "pdf" = pdf.data.kind;
  const pdfContent: string = pdf.data.pdf;
  expectTypeOf(pdf.data).not.toHaveProperty("pages");
  expectTypeOf(client.invoices.render)
    .parameter(1).exclude<undefined>().not.toHaveProperty("getAsPdf");
  expectTypeOf(client.invoices.setLayout)
    .parameter(2).exclude<undefined>().not.toHaveProperty("getAsPdf");
  void [pdfKind, pdfContent];
}

void correlatedRenderResults;
