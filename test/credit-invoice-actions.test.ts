import axios, { type InternalAxiosRequestConfig } from "axios";
import { describe, expect, it } from "vitest";
import {
  createSevdeskClient,
  SevdeskConfigurationError,
  SevdeskResponseValidationError
} from "../src/index.js";
import { adapter, jsonResponse, responseError } from "./helpers.js";

const draft = { id: "8", objectName: "CreditNote", status: "100" };
const confirmed = { confirm: true } as const;

function fixture(reply: (request: InternalAxiosRequestConfig) => unknown) {
  const calls: InternalAxiosRequestConfig[] = [];
  const client = createSevdeskClient({
    apiToken: "test-token",
    retries: { unsafeOperations: true, attempts: 2, baseDelayMs: 0 },
    axiosInstance: axios.create({
      adapter: adapter((config) => {
        calls.push(config);
        return jsonResponse(config, reply(config));
      })
    })
  });
  return { client, calls };
}

describe("invoice partial payment", () => {
  it.each([true, false])("preserves the server's boolean result %s", async (objects) => {
    const { client, calls } = fixture(() => ({ objects }));
    const result = await client.invoices.isPartiallyPaid("12", { timeoutMs: 3200 });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      method: "get",
      url: "/Invoice/12/getIsPartiallyPaid",
      timeout: 3200
    });
    expect(calls[0]?.params).toBeUndefined();
    expect(calls[0]?.data).toBeUndefined();
    expect(result.data).toBe(objects);
    expect(result.objects).toBe(objects);
    expect(result.raw.data).toEqual({ objects });
  });

  it.each([{}, { objects: "false" }, { objects: 1 }])("rejects malformed indicators", async (json) => {
    const { client } = fixture(() => json);
    await expect(client.invoices.isPartiallyPaid(12)).rejects.toBeInstanceOf(
      SevdeskResponseValidationError
    );
  });
});

describe("credit note actions", () => {
  it("checks the draft before deleting and returns a receipt even for an empty result", async () => {
    const { client, calls } = fixture(({ method }) =>
      method === "get" ? { objects: [draft] } : { objects: [] }
    );
    const receipt = await client.creditNotes.delete("8", confirmed, { timeoutMs: 3210 });
    expect(calls.map(({ method, url, timeout }) => [method, url, timeout])).toEqual([
      ["get", "/CreditNote/8", 3210],
      ["delete", "/CreditNote/8", 3210]
    ]);
    expect(calls[1]?.params).toBeUndefined();
    expect(calls[1]?.data).toBeUndefined();
    expect(receipt).toMatchObject({
      performed: true,
      operationId: "deletecreditNote",
      status: 200,
      data: [],
      json: { objects: [] },
      raw: { data: { objects: [] } }
    });
  });

  it("refuses non-drafts and mismatched IDs before the write", async () => {
    for (const [current, error] of [
      [{ ...draft, status: "200" }, SevdeskConfigurationError],
      [{ ...draft, status: "999" }, SevdeskConfigurationError],
      [{ ...draft, id: "9" }, SevdeskResponseValidationError]
    ] as const) {
      const { client, calls } = fixture(() => ({ objects: [current] }));
      await expect(client.creditNotes.delete(8, confirmed)).rejects.toBeInstanceOf(error);
      expect(calls.map(({ method }) => method)).toEqual(["get"]);
    }
  });

  it("uses the printing code and keeps the original response alongside the full PDF", async () => {
    const objects = { pdf: "UERG", docId: "test", parameters: [], thumbs: [], pages: 1 };
    const { client, calls } = fixture(() => ({ objects }));
    const printed = await client.creditNotes.sendByPrinting("8", confirmed, { timeoutMs: 4200 });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: "get", timeout: 4200 });
    expect(axios.getUri(calls[0]!)).toMatch(/\/CreditNote\/8\/sendByWithRender\?sendType=PRN$/);
    expect(calls[0]?.data).toBeUndefined();
    expect(printed.data).toEqual({ kind: "pdf", pdf: "UERG", docId: "test", parameters: [] });
    expect(printed.objects).toEqual(objects);
    expect(printed.json).toEqual({ objects });
    expect(printed.raw.data).toEqual({ objects });
  });

  it("also accepts the top-level PDF shown in the vendor specification", async () => {
    const { client } = fixture(() => ({ pdf: "UERG" }));
    const result = await client.creditNotes.sendByPrinting(8, confirmed);
    expect(result.data).toEqual({ kind: "pdf", pdf: "UERG" });
    expect(result.json).toEqual({ pdf: "UERG" });
  });

  it("rejects obsolete or malformed print responses without replay", async () => {
    for (const objects of [{ pages: 1 }, { pdf: " " }, { pdf: "UERG", parameters: "bad" }]) {
      const { client, calls } = fixture(() => ({ objects }));
      await expect(client.creditNotes.sendByPrinting(8, confirmed)).rejects.toBeInstanceOf(
        SevdeskResponseValidationError
      );
      expect(calls).toHaveLength(1);
    }
  });

  it.each(["sendByPrinting", "delete"] as const)("requires confirmation before %s", async (action) => {
    const { client, calls } = fixture(() => ({}));
    await expect(client.creditNotes[action](8, { confirm: false } as never)).rejects.toBeInstanceOf(
      SevdeskConfigurationError
    );
    await expect(client.creditNotes[action](0, confirmed)).rejects.toBeInstanceOf(
      SevdeskConfigurationError
    );
    expect(calls).toHaveLength(0);
  });

  it.each(["sendByPrinting", "delete"] as const)("never replays %s after a 503", async (action) => {
    const { client, calls } = fixture((config) => {
      if (config.method === "get" && config.url === "/CreditNote/8") return { objects: [draft] };
      throw responseError(config, 503, {});
    });
    await expect(
      client.creditNotes[action](8, confirmed, { retry: { attempts: 3, unsafe: true } })
    ).rejects.toMatchObject({ status: 503 });
    expect(calls).toHaveLength(action === "delete" ? 2 : 1);
  });
});
