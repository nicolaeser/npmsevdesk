import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { describe, expect, it } from "vitest";
import {
  createSevdeskClient,
  SevdeskCancellationError,
  SevdeskConfigurationError,
  SevdeskNotFoundError,
  SevdeskResponseValidationError,
  SevdeskServerError,
  SevdeskTimeoutError,
  type SevdeskClient
} from "../src/index.js";
import { operationCatalog } from "../src/raw.js";
import { adapter, jsonResponse, requestJson, responseError } from "./helpers.js";

function fixture(reply: (config: InternalAxiosRequestConfig) => unknown) {
  const calls: InternalAxiosRequestConfig[] = [];
  const client = createSevdeskClient({
    apiToken: "test-token",
    retries: { unsafeOperations: true, attempts: 3, baseDelayMs: 0 },
    axiosInstance: axios.create({
      adapter: adapter((config) => {
        calls.push(config);
        return jsonResponse(config, reply(config));
      })
    })
  });
  return { client, calls };
}

const confirmed = { confirm: true } as const;
const job = { id: 77, objectName: "LetterJob", statusMsg: "example", chargedPrice: "1.10" };

const documents = [
  {
    name: "invoices",
    path: "/Invoice/12",
    bundle: (client: SevdeskClient) => client.invoices,
    rawSend: (client: SevdeskClient) =>
      client.raw.invoice.sendInvoiceViaPost({
        path: { invoiceId: 12 },
        body: {},
        options: { retry: { attempts: 3, unsafe: true } }
      }),
    send: "sendInvoiceViaPost",
    list: "getInvoiceLetterJobs"
  },
  {
    name: "creditNotes",
    path: "/CreditNote/12",
    bundle: (client: SevdeskClient) => client.creditNotes,
    rawSend: (client: SevdeskClient) =>
      client.raw.creditNote.sendCreditNoteViaPost({
        path: { creditNoteId: 12 },
        body: {},
        options: { retry: { attempts: 3, unsafe: true } }
      }),
    send: "sendCreditNoteViaPost",
    list: "getCreditNoteLetterJobs"
  },
  {
    name: "orders",
    path: "/Order/12",
    bundle: (client: SevdeskClient) => client.orders,
    rawSend: (client: SevdeskClient) =>
      client.raw.order.sendOrderViaPost({
        path: { orderId: 12 },
        body: {},
        options: { retry: { attempts: 3, unsafe: true } }
      }),
    send: "sendOrderViaPost",
    list: "getOrderLetterJobs"
  }
] as const;

describe.each(documents)("postal dispatch of $name", ({ name, path, bundle, rawSend, send, list }) => {
  it("is listed as a write that is never repeated", () => {
    expect(operationCatalog[send]).toMatchObject({
      method: "POST",
      retrySafe: false,
      neverRetry: true
    });
    expect(operationCatalog[list]).toMatchObject({ method: "GET", retrySafe: true });
    expect(operationCatalog[list].neverRetry).toBeUndefined();
  });

  it("orders one letter and returns the letter job from the answer", async () => {
    for (const objects of [job, [job], [{ id: "12", objectName: "Invoice" }, job]]) {
      const { client, calls } = fixture(() => ({ objects }));
      const sent = await bundle(client).sendByPost("12", confirmed, { timeoutMs: 60_000 });
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({ method: "post", url: `${path}/sendViaPost`, timeout: 60_000 });
      expect(requestJson(calls[0]!)).toEqual({});
      expect(sent.data).toEqual({ letterJobs: [{ ...job, id: "77" }] });
      expect(sent.json).toEqual({ objects });
    }
  });

  it("reports no letter job when the answer names none", async () => {
    for (const objects of [null, [], { id: "12", objectName: "Invoice" }]) {
      const { client } = fixture(() => ({ objects }));
      expect((await bundle(client).sendByPost(12, confirmed)).data).toEqual({ letterJobs: [] });
    }
  });

  it("treats an unreadable success as unconfirmed", async () => {
    for (const json of [{ error: { message: "x" }, objects: null }, {}, null, "done", { objects: "x" }]) {
      const { client, calls } = fixture(() => json);
      await expect(bundle(client).sendByPost(12, confirmed)).rejects.toMatchObject({
        constructor: SevdeskResponseValidationError,
        message: expect.stringContaining("check listLetterJobs before sending again")
      });
      expect(calls).toHaveLength(1);
    }
  });

  it("requires confirmation and a valid ID before any request", async () => {
    const { client, calls } = fixture(() => ({ objects: job }));
    for (const options of [undefined, {}, { confirm: false }]) {
      await expect(bundle(client).sendByPost(12, options as never)).rejects.toThrow(
        `${name}.sendByPost orders a paid letter`
      );
    }
    await expect(bundle(client).sendByPost(0, confirmed)).rejects.toBeInstanceOf(
      SevdeskConfigurationError
    );
    expect(calls).toHaveLength(0);
  });

  it("never repeats a dispatch, even with unsafe retries", async () => {
    const failures = [
      [(config: InternalAxiosRequestConfig) => responseError(config, 503, {}), SevdeskServerError],
      [
        (config: InternalAxiosRequestConfig) =>
          new AxiosError("timeout", AxiosError.ECONNABORTED, config),
        SevdeskTimeoutError
      ]
    ] as const;
    for (const [failure, expected] of failures) {
      const { client, calls } = fixture((config) => {
        throw failure(config);
      });
      await expect(
        bundle(client).sendByPost(12, confirmed, { retry: { attempts: 3, unsafe: true } })
      ).rejects.toBeInstanceOf(expected);
      expect(calls).toHaveLength(1);
      await expect(rawSend(client)).rejects.toBeInstanceOf(expected);
      expect(calls).toHaveLength(2);
    }
  });

  it("reads the letter jobs as an array, a single object or null", async () => {
    for (const [objects, expected] of [
      [[], []],
      [null, []],
      [job, [{ ...job, id: "77" }]],
      [[job, { statusMsg: "example" }], [{ ...job, id: "77" }, { id: null, statusMsg: "example" }]]
    ] as const) {
      const { client, calls } = fixture(() => ({ objects }));
      const jobs = await bundle(client).listLetterJobs("12");
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({ method: "get", url: `${path}/getLetterJobs` });
      expect(calls[0]?.data).toBeUndefined();
      expect(jobs.data).toEqual(expected);
      expect(jobs.json).toEqual({ objects });
    }
  });

  it("never reports an unreadable answer as no letter jobs", async () => {
    for (const json of [
      { error: { message: "x" }, objects: null }, {}, null, { objects: "none" }, { objects: ["row"] }
    ]) {
      await expect(bundle(fixture(() => json).client).listLetterJobs(12)).rejects.toBeInstanceOf(
        SevdeskResponseValidationError
      );
    }
    const missing = fixture((config) => {
      throw responseError(config, 404, { error: { message: "x" }, objects: null });
    });
    await expect(bundle(missing.client).listLetterJobs(12)).rejects.toBeInstanceOf(
      SevdeskNotFoundError
    );
  });

  it("passes the abort signal on and does not retry a cancelled read", async () => {
    const controller = new AbortController();
    const { client, calls } = fixture((config) => {
      controller.abort();
      throw new axios.CanceledError("canceled", config);
    });
    await expect(
      bundle(client).listLetterJobs(12, { signal: controller.signal })
    ).rejects.toBeInstanceOf(SevdeskCancellationError);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.signal).toBe(controller.signal);
  });
});
