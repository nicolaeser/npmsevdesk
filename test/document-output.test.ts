import axios, { type InternalAxiosRequestConfig } from "axios";
import { describe, expect, it } from "vitest";
import type { DocumentPdfOptions } from "../src/bundles/index.js";
import { createSevdeskClient, type SevdeskClient } from "../src/client/sevdesk-client.js";
import { SevdeskConfigurationError, SevdeskResponseValidationError } from "../src/utils/errors.js";
import { fileEnvelopeBytes } from "../src/utils/files.js";
import { adapter, jsonResponse, pdfResponse, requestJson, responseError } from "./helpers.js";

const pdfEnvelope = {
  filename: "DOC-1.pdf",
  mimetype: "application/pdf",
  base64Encoded: true,
  content: "JVBERi0="
};

function pdfFixture(envelope: Readonly<Record<string, unknown>> = pdfEnvelope) {
  const calls: InternalAxiosRequestConfig[] = [];
  const client = createSevdeskClient({
    apiToken: "test-token",
    axiosInstance: axios.create({
      adapter: adapter((config) => {
        calls.push(config);
        return pdfResponse(config, envelope);
      })
    })
  });
  const requests = () =>
    calls.map((call) => {
      const url = new URL(axios.getUri(call));
      return `${call.method} ${url.pathname.replace("/api/v1", "")}${url.search}`;
    });
  return { client, requests };
}

describe.each([
  {
    path: "/Invoice/7/getPdf",
    getPdf: (client: SevdeskClient, options?: DocumentPdfOptions) =>
      client.invoices.getPdf(7, options),
    getRawPdf: (client: SevdeskClient, download: boolean) =>
      client.raw.invoice.invoiceGetPdf({
        path: { invoiceId: 7 }, query: { download, preventSendBy: true }
      })
  },
  {
    path: "/CreditNote/7/getPdf",
    getPdf: (client: SevdeskClient, options?: DocumentPdfOptions) =>
      client.creditNotes.getPdf(7, options),
    getRawPdf: (client: SevdeskClient, download: boolean) =>
      client.raw.creditNote.creditNoteGetPdf({
        path: { creditNoteId: 7 }, query: { download, preventSendBy: true }
      })
  },
  {
    path: "/Order/7/getPdf",
    getPdf: (client: SevdeskClient, options?: DocumentPdfOptions) =>
      client.orders.getPdf(7, { ...options, confirmCommit: true }),
    getRawPdf: (client: SevdeskClient, download: boolean) =>
      client.raw.order.orderGetPdf({
        path: { orderId: 7 }, query: { download, preventSendBy: true }
      })
  }
])("PDF output from $path", ({ path, getPdf, getRawPdf }) => {
  it.each([undefined, { download: true }, { download: false }])(
    "returns the file envelope without sending download for %j",
    async (options) => {
      const { client, requests } = pdfFixture();
      const pdf = await getPdf(client, options);
      expect(requests()).toEqual([`get ${path}?preventSendBy=true`]);
      expect(pdf.data).toEqual({
        filename: "DOC-1.pdf",
        mimeType: "application/pdf",
        base64Encoded: true,
        content: "JVBERi0="
      });
      expect(Buffer.from(fileEnvelopeBytes(pdf.data)).toString()).toBe("%PDF-");
      expect(pdf.objects).toEqual(pdfEnvelope);
      expect(pdf.json).toEqual({ objects: pdfEnvelope });
      expect(pdf.raw.data).toEqual({ objects: pdfEnvelope });
    }
  );
  it("changes the send state only when markAsDownloaded is set", async () => {
    const { client, requests } = pdfFixture();
    await getPdf(client, { markAsDownloaded: false });
    await getPdf(client, { markAsDownloaded: true, download: true });
    expect(requests()).toEqual([
      `get ${path}?preventSendBy=true`,
      `get ${path}?preventSendBy=false`
    ]);
  });
  it("keeps the bare extension sevdesk uses as a draft filename", async () => {
    const { client } = pdfFixture({ ...pdfEnvelope, filename: ".pdf" });
    expect((await getPdf(client)).data.filename).toBe(".pdf");
  });
  it("requires content unless download is false", async () => {
    const { client } = pdfFixture({ filename: "DOC-1.pdf" });
    await expect(getPdf(client)).rejects.toBeInstanceOf(SevdeskResponseValidationError);
    await expect(getPdf(client, { download: true })).rejects.toBeInstanceOf(
      SevdeskResponseValidationError
    );
    expect((await getPdf(client, { download: false })).data).toEqual({
      filename: "DOC-1.pdf",
      base64Encoded: false
    });
  });
  it.each([true, false])("leaves download=%j to raw callers", async (download) => {
    const { client, requests } = pdfFixture();
    const result = await getRawPdf(client, download);
    expect(requests()).toEqual([`get ${path}?download=${download}&preventSendBy=true`]);
    expect(result.raw.headers["content-type"]).toBe("application/pdf; charset=UTF-8");
    expect(result.data).toMatch(/^%PDF-/);
  });
});

describe("curated document output", () => {
  it("returns the rendered invoice PDF and required XML", async () => {
    const calls: Array<{
      readonly url?: string;
      readonly params?: unknown;
      readonly body?: unknown;
    }> = [];
    const client = createSevdeskClient({
      apiToken: "test-token",
      axiosInstance: axios.create({
        adapter: adapter((config) => {
          calls.push({
            ...(config.url === undefined ? {} : { url: config.url }),
            ...(config.params === undefined ? {} : { params: config.params }),
            body: requestJson(config)
          });
          if (config.url?.endsWith("/render")) {
            return jsonResponse(config, {
              pdf: "UERG",
              docId: "pdf-doc",
              pages: 2,
              thumbs: ["obsolete"]
            });
          }
          if (config.url?.endsWith("/getXml")) {
            return jsonResponse(config, { objects: '<?xml version="1.0"?><invoice/>' });
          }
          throw new Error(`Unexpected request ${config.method} ${config.url}`);
        })
      })
    });
    const pdf = await client.invoices.render(1, { forceReload: true });
    expect(pdf.data).toEqual({ kind: "pdf", pdf: "UERG", docId: "pdf-doc" });
    expect(pdf.json).toMatchObject({ pdf: "UERG", pages: 2, thumbs: ["obsolete"] });
    expect(calls[0]).toMatchObject({
      url: "/Invoice/1/render",
      body: { forceReload: true }
    });
    expect(calls[0]?.params).toBeUndefined();
    const xml = await client.invoices.getXml(1);
    expect(xml.data).toBe('<?xml version="1.0"?><invoice/>');
    expect(xml.json).toEqual({ objects: '<?xml version="1.0"?><invoice/>' });
  });
  it("rejects a render response that has no PDF", async () => {
    const client = createSevdeskClient({
      apiToken: "test-token",
      axiosInstance: axios.create({
        adapter: adapter((config) =>
          jsonResponse(config, { docId: "meta-doc", pages: 2, thumbs: ["thumb"] })
        )
      })
    });
    await expect(client.invoices.render(1)).rejects.toBeInstanceOf(SevdeskResponseValidationError);
  });
  it("rejects empty invoice XML", async () => {
    const client = createSevdeskClient({
      apiToken: "test-token",
      axiosInstance: axios.create({
        adapter: adapter((config) => jsonResponse(config, { objects: "  " }))
      })
    });
    await expect(client.invoices.getXml(1)).rejects.toBeInstanceOf(SevdeskResponseValidationError);
  });
  it("normalizes reset, packing-list and contract-note resources", async () => {
    let calls = 0;
    const client = createSevdeskClient({
      apiToken: "test-token",
      axiosInstance: axios.create({
        adapter: adapter((config) => {
          calls += 1;
          if (config.url === "/Invoice/1/resetToDraft") {
            return jsonResponse(config, { objects: invoice(1, "100") });
          }
          if (config.url === "/Invoice/1/resetToOpen") {
            return jsonResponse(config, { objects: invoice(1, "200") });
          }
          if (config.url === "/CreditNote/2/resetToDraft") {
            return jsonResponse(config, { objects: creditNote(2, "100") });
          }
          if (config.url === "/CreditNote/2/resetToOpen") {
            return jsonResponse(config, { objects: creditNote(2, "200") });
          }
          if (config.url?.includes("createPackingListFromOrder")) {
            return jsonResponse(config, { objects: order(31, "100") });
          }
          if (config.url?.includes("createContractNoteFromOrder")) {
            return jsonResponse(config, { objects: order(32, "100") });
          }
          throw new Error(`Unexpected request ${config.method} ${config.url}`);
        })
      })
    });
    await expect(client.invoices.resetToOpen(1, {} as never)).rejects.toBeInstanceOf(
      SevdeskConfigurationError
    );
    expect(calls).toBe(0);
    expect((await client.invoices.resetToDraft(1)).data.status).toBe("DRAFT");
    expect(
      (await client.invoices.resetToOpen(1, { confirmUnlinkTransactions: true })).data.status
    ).toBe("OPEN");
    expect((await client.creditNotes.resetToDraft(2)).data.status).toBe("DRAFT");
    expect(
      (await client.creditNotes.resetToOpen(2, { confirmUnlinkTransactions: true })).data.status
    ).toBe("OPEN");
    expect((await client.orders.createPackingList(3)).data).toMatchObject({
      id: "31",
      objectName: "Order",
      status: "DRAFT"
    });
    expect((await client.orders.createContractNote(3)).data).toMatchObject({
      id: "32",
      objectName: "Order",
      status: "DRAFT"
    });
  });
  it("never retries the potentially committing order PDF endpoint", async () => {
    let attempts = 0;
    const client = createSevdeskClient({
      apiToken: "test-token",
      retries: {
        attempts: 2,
        baseDelayMs: 0,
        maxDelayMs: 0,
        unsafeOperations: true
      },
      axiosInstance: axios.create({
        adapter: adapter((config) => {
          attempts += 1;
          return Promise.reject(responseError(config, 503, {}));
        })
      })
    });
    await expect(client.orders.getPdf(1, { confirmCommit: true })).rejects.toThrow();
    expect(attempts).toBe(1);
  });
});

function invoice(id: number, status: string) {
  return { id: String(id), objectName: "Invoice", status };
}

function creditNote(id: number, status: string) {
  return { id: String(id), objectName: "CreditNote", status };
}

function order(id: number, status: string) {
  return { id: String(id), objectName: "Order", status };
}
