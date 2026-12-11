import axios, { type InternalAxiosRequestConfig } from "axios";
import { describe, expect, it } from "vitest";
import {
  createSevdeskClient,
  refs,
  SevdeskConfigurationError,
  SevdeskResponseValidationError,
  SevdeskServerError
} from "../src/index.js";
import { adapter, jsonResponse, requestJson, responseError } from "./helpers.js";

function fixture(...responses: unknown[]) {
  const calls: InternalAxiosRequestConfig[] = [];
  const client = createSevdeskClient({
    apiToken: "test-token",
    retries: { unsafeOperations: true, attempts: 3, baseDelayMs: 1 },
    axiosInstance: axios.create({
      adapter: adapter((config) => {
        calls.push(config);
        const data = responses.shift();
        if (data === 503) throw responseError(config, 503, {});
        return jsonResponse(config, data, config.method === "post" ? 201 : 200);
      })
    })
  });
  return { client, calls };
}

const opts = { resourceVersion: "2.0", retry: { attempts: 3, unsafe: true } } as const;

describe("documents", () => {
  it("serializes contact filters and embeds and preserves status evidence", async () => {
    const json = {
      objects: [
        { id: 1, objectName: "Document", status: "100" },
        { id: "2", objectName: "Document", status: "990" },
        { id: "3", objectName: "Document" }
      ],
      total: 14
    };
    const { client, calls } = fixture(json);
    expect(client.bundles.documents).toBe(client.documents);
    const result = await client.documents.list(
      {
        contact: refs.contact(7),
        limit: 3,
        offset: 2,
        countAll: true,
        embed: ["folder", "object"]
      },
      opts
    );
    expect(calls[0]).toMatchObject({ method: "get", url: "/Document" });
    expect(calls[0]!.headers.get("X-Version")).toBe("2.0");
    expect(Object.fromEntries(new URL(axios.getUri(calls[0]!)).searchParams)).toEqual({
      "contact[id]": "7",
      "contact[objectName]": "Contact",
      embed: "folder,object",
      limit: "3",
      offset: "2",
      countAll: "true"
    });
    expect(result.data).toEqual([
      { id: "1", objectName: "Document", status: "ACTIVE", statusCode: 100, statusKnown: true },
      { id: "2", objectName: "Document", status: "UNKNOWN", statusCode: 990, statusKnown: false },
      { id: "3", objectName: "Document" }
    ]);
    expect(result.pagination).toMatchObject({ total: 14, returned: 3, nextOffset: 5 });
    expect(result.objects).toEqual(json.objects);
    expect(result.json).toEqual(json);
    expect(result.raw.data).toEqual(json);
  });
  it("rejects malformed collections, entities, and status values", async () => {
    for (const objects of [
      {},
      [{ id: 0 }],
      [{ id: 1, objectName: "Order" }],
      [{ id: 1, status: "bad" }]
    ]) {
      const { client } = fixture({ objects });
      await expect(client.documents.list()).rejects.toBeInstanceOf(SevdeskResponseValidationError);
    }
  });
});

describe("private transaction rules", () => {
  it("paginates, creates with exact case-sensitive criteria, and returns a delete receipt", async () => {
    const rule = {
      id: "7",
      objectName: "PrivateTransactionRule",
      paymentPurpose: " AbC ",
      counterpartName: "Test"
    };
    const { client, calls } = fixture({ objects: [rule], total: "8" }, rule, { objects: [] });
    expect(client.bundles.privateTransactionRules).toBe(client.privateTransactionRules);
    const rules = client.privateTransactionRules;
    const listed = await rules.list(
      { limit: 1, offset: 3, countAll: true, embed: ["sevClient"] },
      opts
    );
    expect(calls[0]).toMatchObject({ method: "get", url: "/PrivateTransactionRule" });
    expect(Object.fromEntries(new URL(axios.getUri(calls[0]!)).searchParams)).toEqual({
      limit: "1",
      offset: "3",
      countAll: "true",
      embed: "sevClient"
    });
    expect(listed.pagination).toMatchObject({ total: 8, returned: 1, nextOffset: 4 });
    expect(listed.data).toEqual([rule]);
    expect(listed.json.objects).toEqual([rule]);
    const created = await rules.create({ paymentPurpose: " AbC ", counterpartName: "Test" }, opts);
    expect(calls[1]).toMatchObject({ method: "post", url: "/PrivateTransactionRule" });
    expect(requestJson(calls[1]!)).toEqual({
      objectName: "PrivateTransactionRule",
      paymentPurpose: " AbC ",
      counterpartName: "Test"
    });
    expect(created.data).toEqual(rule);
    expect(created.objects).toEqual(rule);
    expect(created.raw.data).toEqual(rule);
    const receipt = await rules.delete("7", { confirm: true }, opts);
    expect(calls[2]).toMatchObject({ method: "delete", url: "/PrivateTransactionRule/7" });
    expect(receipt).toMatchObject({
      performed: true,
      status: 200,
      operationId: "deletePrivateTransactionRule",
      json: { objects: [] }
    });
    for (const config of calls) expect(config.headers.get("X-Version")).toBe("2.0");
  });
  it("requires a real match criterion and validates pagination, references and confirmation locally", async () => {
    const { client, calls } = fixture();
    const rules = client.privateTransactionRules;
    for (const input of [
      {},
      { paymentPurpose: "   " },
      { counterpartName: "Test", paymentPurpose: null }
    ]) {
      await expect(rules.create(input as never)).rejects.toBeInstanceOf(SevdeskConfigurationError);
    }
    await expect(rules.delete(1, { confirm: false } as never)).rejects.toBeInstanceOf(
      SevdeskConfigurationError
    );
    await expect(rules.delete(0, { confirm: true })).rejects.toBeInstanceOf(
      SevdeskConfigurationError
    );
    await expect(rules.list({ offset: -1 })).rejects.toBeInstanceOf(SevdeskConfigurationError);
    await expect(client.documents.list({ limit: 0 })).rejects.toBeInstanceOf(
      SevdeskConfigurationError
    );
    await expect(client.documents.list({ contact: refs.part(3) as never })).rejects.toBeInstanceOf(
      SevdeskConfigurationError
    );
    expect(calls).toHaveLength(0);
  });
  it("rejects unexpected rule identities on both reads and writes", async () => {
    const { client } = fixture({ objects: [{ id: 1, objectName: "Other" }] }, { id: "-7" });
    await expect(client.privateTransactionRules.list()).rejects.toBeInstanceOf(
      SevdeskResponseValidationError
    );
    await expect(
      client.privateTransactionRules.create({ counterpartName: "Test" })
    ).rejects.toBeInstanceOf(SevdeskResponseValidationError);
  });
  it("never retries ambiguous writes even when unsafe retries are configured", async () => {
    const { client, calls } = fixture(503, 503);
    await expect(
      client.privateTransactionRules.create({ paymentPurpose: "Test" }, opts)
    ).rejects.toBeInstanceOf(SevdeskServerError);
    await expect(
      client.privateTransactionRules.delete(7, { confirm: true }, opts)
    ).rejects.toBeInstanceOf(SevdeskServerError);
    expect(calls.map((call) => call.method)).toEqual(["post", "delete"]);
    expect(requestJson(calls[0]!)).toEqual({
      objectName: "PrivateTransactionRule",
      paymentPurpose: "Test"
    });
  });
});
