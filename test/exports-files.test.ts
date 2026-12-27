import axios, { type AxiosResponse, type InternalAxiosRequestConfig } from "axios";
import { describe, expect, it } from "vitest";
import {
  createSevdeskClient,
  fileEnvelopeBytes,
  SevdeskConfigurationError,
  SevdeskNotFoundError,
  SevdeskResponseValidationError,
  SevdeskServerError,
  type SevdeskClient,
  type SevdeskDateInput
} from "../src/index.js";
import { operationCatalog as documentedCatalog } from "../src/client/operation-catalog.js";
import { operationCatalog } from "../src/raw.js";
import { adapter, responseError, wireResponse } from "./helpers.js";

const csvEnvelope = {
  objects: { filename: "list.csv", mimetype: "text/csv", base64Encoded: true, content: "YTti" }
};
const zipBytes = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x80, 0xff, 0xfe, 0xc3, 0x28]);
const zipHeaders = {
  "content-type": "application/zip; charset=UTF-8'",
  "content-disposition": 'attachment; filename="Belege_27.12.26.zip"'
};

function fixture(
  respond: (config: InternalAxiosRequestConfig) => AxiosResponse = (config) =>
    wireResponse(config, csvEnvelope)
) {
  const calls: InternalAxiosRequestConfig[] = [];
  const client = createSevdeskClient({
    apiToken: "test-token",
    retries: { unsafeOperations: true, attempts: 2, baseDelayMs: 1 },
    axiosInstance: axios.create({
      adapter: adapter((config) => {
        calls.push(config);
        return respond(config);
      })
    })
  });
  const requests = () =>
    calls.map((call) => {
      const url = new URL(axios.getUri(call));
      return {
        method: call.method,
        path: url.pathname.replace("/api/v1", ""),
        query: Object.fromEntries(url.searchParams)
      };
    });
  return { client, calls, requests };
}

const seconds = (value: string) => String(Date.parse(value) / 1_000);

type DateFilter = { readonly startDate: SevdeskDateInput; readonly endDate: SevdeskDateInput };

const ranged = [
  ["/Export/invoiceCsv", (c: SevdeskClient, filter: DateFilter) => c.exports.invoices({ filter })],
  ["/Export/invoiceZip", (c: SevdeskClient, filter: DateFilter) => c.exports.invoiceZip({ filter })],
  ["/Export/creditNoteCsv", (c: SevdeskClient, filter: DateFilter) => c.exports.creditNotes({ filter })],
  ["/Export/voucherListCsv", (c: SevdeskClient, filter: DateFilter) => c.exports.vouchers({ filter })],
  ["/Export/voucherZip", (c: SevdeskClient, filter: DateFilter) => c.exports.voucherZip({ filter })],
  ["/Export/transactionsCsv", (c: SevdeskClient, filter: DateFilter) => c.exports.transactions({ filter })],
  ["/Report/invoicelist", (c: SevdeskClient, filter: DateFilter) => c.reports.invoices({ filter })],
  ["/Report/orderlist", (c: SevdeskClient, filter: DateFilter) => c.reports.orders({ filter })],
  ["/Report/voucherlist", (c: SevdeskClient, filter: DateFilter) => c.reports.vouchers({ filter })]
] as const;

describe.each(ranged)("date range of %s", (path, call) => {
  it.each([
    ["2026-12-01", "2026-12-31"],
    ["01.12.2026", "31.12.2026"],
    ["2026-12-01T00:00:00+01:00", "2026-12-31T22:59:59Z"],
    [new Date("2026-11-30T23:00:00.000Z"), new Date("2026-12-31T22:59:59.999Z")],
    [1796079600, 1798757999],
    ["1796079600", "1798757999"]
  ])("sends Unix seconds for %s to %s", async (startDate, endDate) => {
    const { client, requests } = fixture();
    await call(client, { startDate, endDate });
    expect(requests()[0]).toMatchObject({
      method: "get",
      path,
      query: {
        "sevQuery[filter][startDate]": "1796079600",
        "sevQuery[filter][endDate]": "1798757999"
      }
    });
  });
  it.each([
    "", "2026-13-01", "2026-02-30", "1.12.2026", "20261201", "0026-12-01", "last week",
    "2026-12-01T00:00:00", 1796079600000, 1796079600.5, Number.NaN, -1, new Date(Number.NaN),
    null as never
  ])("rejects the start date %s before sending", (startDate) => {
    const { client, calls } = fixture();
    expect(() => call(client, { startDate, endDate: "2026-12-31" })).toThrow(
      SevdeskConfigurationError
    );
    expect(calls).toHaveLength(0);
  });
  it("rejects a range that ends before it starts", () => {
    const { client } = fixture();
    expect(() => call(client, { startDate: "2026-12-02", endDate: "2026-12-01" })).toThrow(
      "endDate must not precede startDate"
    );
  });
});

describe("calendar dates", () => {
  it.each([
    ["2026-01-15", "2026-01-15T00:00:00+01:00", "2026-01-15T23:59:59+01:00"],
    ["2026-07-15", "2026-07-15T00:00:00+02:00", "2026-07-15T23:59:59+02:00"],
    ["2026-03-29", "2026-03-29T00:00:00+01:00", "2026-03-29T23:59:59+02:00"],
    ["2026-10-25", "2026-10-25T00:00:00+02:00", "2026-10-25T23:59:59+01:00"],
    ["2028-02-29", "2028-02-29T00:00:00+01:00", "2028-02-29T23:59:59+01:00"],
    ["2026-12-31", "2026-12-31T00:00:00+01:00", "2026-12-31T23:59:59+01:00"]
  ])("covers the whole German day %s", async (day, start, end) => {
    const { client, requests } = fixture();
    await client.exports.vouchers({ filter: { startPayDate: day, endPayDate: day } });
    await client.reports.vouchers({ filter: { startPayDate: day, endPayDate: day } });
    for (const { query } of requests()) {
      expect(query).toMatchObject({
        "sevQuery[filter][startPayDate]": seconds(start),
        "sevQuery[filter][endPayDate]": seconds(end)
      });
    }
    expect(() =>
      client.exports.vouchers({ filter: { startPayDate: "2026-12-02", endPayDate: "2026-12-01" } })
    ).toThrow("endPayDate must not precede startPayDate");
  });
});

describe("file downloads", () => {
  it.each([
    ["voucherZip", "/Export/voucherZip"],
    ["invoiceZip", "/Export/invoiceZip"]
  ] as const)("%s always requests and preserves the binary ZIP", async (method, path) => {
    const { client, requests, calls } = fixture((config) =>
      wireResponse(config, zipBytes, zipHeaders)
    );
    for (const input of [undefined, { download: false }, { download: true }]) {
      const zip = await client.exports[method](input, { timeoutMs: 5_000 });
      expect(zip.data).toEqual({
        filename: "Belege_27.12.26.zip",
        mimeType: "application/zip",
        base64Encoded: true,
        content: Buffer.from(zipBytes).toString("base64")
      });
      expect(fileEnvelopeBytes(zip.data)).toEqual(zipBytes);
      expect(zip.objects).toMatchObject({ mimetype: "application/zip", base64Encoded: true });
      expect(zip.raw.headers["content-type"]).toBe(zipHeaders["content-type"]);
    }
    expect(requests().map(({ query }) => query.download)).toEqual(["true", "true", "true"]);
    expect(requests()[0]?.path).toBe(path);
    expect(calls[0]).toMatchObject({ responseType: "arraybuffer", timeout: 5_000 });
  });

  it.each([
    ["application/pdf; charset=UTF-8", "27-12-2026_Alle Belege_.pdf", (c: SevdeskClient) =>
      c.reports.vouchers({ download: true })],
    ["application/pdf; charset=UTF-8", "27-12-2026_Alle Kontakte.pdf", (c: SevdeskClient) =>
      c.reports.contacts({ download: true })],
    ["text/csv; charset=UTF-8", "creditNotes.csv", (c: SevdeskClient) =>
      c.exports.creditNotes({ download: true })],
    ["text/csv; charset=UTF-8", "contacts.csv", (c: SevdeskClient) =>
      c.exports.contacts({ download: true })]
  ] as const)("builds the envelope for a bare %s named %s", async (type, filename, call) => {
    const { client, requests } = fixture((config) =>
      wireResponse(config, zipBytes, {
        "content-type": type,
        "content-disposition": `attachment; filename="${filename}"`
      })
    );
    const { data } = await call(client);
    expect(requests()[0]?.query.download).toBe("true");
    expect(data).toMatchObject({ filename, mimeType: type.split(";")[0], base64Encoded: true });
    expect(fileEnvelopeBytes(data)).toEqual(zipBytes);
  });

  it("keeps reading the documented JSON envelope as bytes, text or parsed data", async () => {
    for (const data of [Buffer.from(JSON.stringify(csvEnvelope)), JSON.stringify(csvEnvelope), csvEnvelope]) {
      const { client } = fixture((config) => ({ ...wireResponse(config, csvEnvelope), data }));
      const csv = await client.exports.vouchers();
      expect(csv.json).toEqual(csvEnvelope);
      expect(csv.data).toEqual({
        filename: "list.csv", mimeType: "text/csv", base64Encoded: true, content: "YTti"
      });
    }
  });

  it.each([
    { objects: { filename: "Belege.zip", mimetype: "application/zip", base64Encoded: true, content: null } },
    { objects: null },
    Buffer.from("<html>maintenance</html>")
  ])("rejects a successful response without a file", async (body) => {
    const { client } = fixture((config) => wireResponse(config, body));
    await expect(client.exports.voucherZip()).rejects.toBeInstanceOf(
      SevdeskResponseValidationError
    );
  });

  it("keeps the JSON body of a failed download", async () => {
    const message = "Too few arguments to function Model_Report::voucherlist()";
    const { client, calls } = fixture((config) => {
      const error = responseError(config, 500, undefined);
      error.response = wireResponse(config, { error: { message } }, undefined, 500);
      throw error;
    });
    const failure = await client.reports.vouchers({}, { retry: false }).catch((error) => error);
    expect(failure).toBeInstanceOf(SevdeskServerError);
    expect(failure.responseBody).toEqual({ error: { message } });
    expect(calls).toHaveLength(1);
  });
});

describe("report views", () => {
  it("falls back to all where sevdesk needs a view", async () => {
    const { client, requests } = fixture();
    await client.reports.vouchers();
    await client.reports.invoices();
    await client.reports.orders();
    await client.reports.contacts();
    await client.reports.vouchers({ view: "paid" });
    expect(requests().map(({ path, query }) => [path, query.view])).toEqual([
      ["/Report/voucherlist", "all"],
      ["/Report/invoicelist", "all"],
      ["/Report/orderlist", "all"],
      ["/Report/contactlist", undefined],
      ["/Report/voucherlist", "paid"]
    ]);
    expect(() => client.reports.vouchers({ view: " " })).toThrow(SevdeskConfigurationError);
  });
});

describe("DATEV jobs", () => {
  const range = { startDate: "2026-12-01", endDate: "2026-12-31", scope: "EXTCD" } as const;

  it.each([
    ["datevCsv", "/Export/createDatevCsvZipExportJob"],
    ["datevXml", "/Export/createDatevXmlZipExportJob"]
  ] as const)("%s starts the job with POST and query parameters", async (method, path) => {
    const { client, calls, requests } = fixture((config) =>
      wireResponse(config, { objects: "0a0e1234-job" }, undefined, 201)
    );
    const job = await client.exports[method](range);
    expect(job.data).toBe("0a0e1234-job");
    expect(job.response.status).toBe(201);
    expect(requests()).toEqual([
      { method: "post", path, query: { startDate: "1796079600", endDate: "1798757999", scope: "EXTCD" } }
    ]);
    expect(calls[0]?.data).toBeUndefined();
    await expect(
      client.exports[method]({ ...range, endDate: "2026-11-30" })
    ).rejects.toBeInstanceOf(SevdeskConfigurationError);
    await expect(
      client.exports[method]({ ...range, startDate: undefined as never })
    ).rejects.toBeInstanceOf(SevdeskConfigurationError);
  });

  it.each(["datevCsv", "datevXml"] as const)("never repeats a failed %s start", async (method) => {
    const { client, calls } = fixture((config) => {
      throw responseError(config, 500, {
        error: { message: "Call to a member function getIso() on null" }
      });
    });
    await expect(
      client.exports[method](range, { retry: { attempts: 2, unsafe: true } })
    ).rejects.toBeInstanceOf(SevdeskServerError);
    expect(calls).toHaveLength(1);
  });

  it("differs from the documented catalog only where sevdesk itself does", () => {
    const changed = Object.values(operationCatalog).flatMap((effective) => {
      const documented = documentedCatalog[effective.operationId];
      expect(effective.documentedMethod ?? effective.method).toBe(documented.method);
      expect(effective.path).toBe(documented.path);
      expect(effective.query).toEqual(documented.query);
      expect(effective.retrySafe).toBe(documented.retrySafe);
      const fields = (["method", "deprecated", "removed"] as const).filter(
        (field) => effective[field] !== documented[field]
      );
      return fields.map((field) => [effective.operationId, field, effective[field]]);
    });
    expect(changed).toEqual([
      ["exportDatevCSV", "method", "POST"],
      ["exportDatevDepricated", "removed", true],
      ["exportDatevXML", "method", "POST"],
      ["updateStatus", "deprecated", true]
    ]);
    expect(operationCatalog.exportDatevCSV.retrySafe).toBe(false);
    expect(operationCatalog.exportDatevXML.retrySafe).toBe(false);
  });

  it("reads the DATEV configuration", async () => {
    const config = {
      accountantNumber: "",
      accountantClientNumber: "",
      accountingYearBegin: "2026-01-01T00:00:00+01:00"
    };
    const { client, requests } = fixture((request) => wireResponse(request, { objects: config }));
    const result = await client.exports.getConfig("7");
    expect(result.data).toEqual(config);
    expect(requests()).toEqual([
      { method: "get", path: "/SevClient/7/getExportConfig", query: {} }
    ]);
    const empty = fixture((request) => wireResponse(request, { objects: null }));
    await expect(empty.client.exports.getConfig(7)).rejects.toBeInstanceOf(
      SevdeskResponseValidationError
    );
  });

  it("follows a job from the progress hash to the download link", async () => {
    const progress = { percent: 22.2, current: 22.2, errors: [], total: 100, failure: false };
    const info = {
      jobId: "job-1",
      filename: "DATEV.zip",
      link: "https://files.example.test/DATEV.zip",
      linkExpireDate: "2027-01-03T20:12:04+01:00"
    };
    let finished = false;
    const { client, requests } = fixture((config) => {
      if (config.url === "/Progress/generateDownloadHash") {
        return wireResponse(config, { objects: { progressHash: "hash-1" } });
      }
      if (config.url === "/Progress/getProgress") return wireResponse(config, { objects: progress });
      if (finished) return wireResponse(config, { objects: info });
      throw responseError(config, 404, {
        error: { message: "SEVEXPORT Error: Get job download info failed." }
      });
    });
    const { data } = await client.exports.downloadHash("job-1");
    expect(data).toEqual({ progressHash: "hash-1" });
    expect((await client.exports.progress(data.progressHash)).data).toEqual(progress);
    await expect(client.exports.jobDownloadInfo("job-1")).rejects.toBeInstanceOf(
      SevdeskNotFoundError
    );
    finished = true;
    expect((await client.exports.jobDownloadInfo("job-1")).data).toEqual(info);
    expect(requests().slice(0, 2)).toEqual([
      { method: "get", path: "/Progress/generateDownloadHash", query: { jobId: "job-1" } },
      { method: "get", path: "/Progress/getProgress", query: { hash: "hash-1" } }
    ]);
    const malformed = fixture((config) => wireResponse(config, { objects: [] }));
    await expect(malformed.client.exports.downloadHash("job-1")).rejects.toBeInstanceOf(
      SevdeskResponseValidationError
    );
    await expect(malformed.client.exports.jobDownloadInfo("job-1")).rejects.toBeInstanceOf(
      SevdeskResponseValidationError
    );
  });
});

describe("receipt files", () => {
  const objects = {
    filename: "b5ee7082.pdf", mimetype: null, base64Encoded: true, content: "JVBERi0="
  };
  it.each([
    ["/Voucher/12/downloadDocument", "voucherDownloadDocument", (c: SevdeskClient) =>
      c.vouchers.downloadDocument("12")],
    ["/Document/12/download", "downloadDocument", (c: SevdeskClient) =>
      c.documents.download(12)]
  ] as const)("downloads one file from %s", async (path, operationId, call) => {
    const { client, requests } = fixture((config) => wireResponse(config, { objects }));
    const file = await call(client);
    expect(requests()).toEqual([{ method: "get", path, query: {} }]);
    expect(operationCatalog[operationId]).toMatchObject({ method: "GET", retrySafe: true });
    expect(file.data).toEqual({
      filename: "b5ee7082.pdf", base64Encoded: true, content: "JVBERi0="
    });
    expect(Buffer.from(fileEnvelopeBytes(file.data)).toString()).toBe("%PDF-");
    expect(file.json).toEqual({ objects });
    const empty = fixture((config) => wireResponse(config, { objects: null }));
    await expect(call(empty.client)).rejects.toThrow("sevdesk returned no file for this");
  });
  it("offers both downloads as raw operations", async () => {
    const { client } = fixture((config) => wireResponse(config, { objects }));
    const voucher = await client.raw.voucher.voucherDownloadDocument({ path: { voucherId: 12 } });
    const document = await client.raw.document.downloadDocument({ path: { documentId: 12 } });
    expect([voucher.data, document.data]).toEqual([objects, objects]);
  });
});
