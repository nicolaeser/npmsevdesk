import axios, { type InternalAxiosRequestConfig } from "axios";
import { describe, expect, it } from "vitest";
import { createSevdeskClient, SevdeskConfigurationError } from "../src/index.js";
import { operationCatalog } from "../src/raw.js";
import { adapter, jsonResponse, responseError } from "./helpers.js";

describe("legacy operation compatibility", () => {
  it("flags the retired changeStatus endpoint and retains the original raw request", () => {
    const client = createSevdeskClient({ apiToken: "test-token" });
    expect(operationCatalog.updateStatus).toMatchObject({ deprecated: true, retrySafe: false });
    expect(client.raw.invoice.updateStatus).toBeTypeOf("function");
    expect(client.prepare("updateStatus", { path: { invoiceId: 7 }, body: { value: "100" } }))
      .toMatchObject({ method: "PUT", path: "/Invoice/7/changeStatus", body: { value: "100" } });
    client.dispose();
  });

  it("preserves old DATEV parameter casing, defaults to no enshrinement and never replays", async () => {
    const calls: InternalAxiosRequestConfig[] = [];
    const client = createSevdeskClient({
      apiToken: "test-token",
      retries: { unsafeOperations: true, attempts: 2, baseDelayMs: 1 },
      axiosInstance: axios.create({
        adapter: adapter((config) => {
          calls.push(config);
          if (config.params.enshrine) throw responseError(config, 503, {});
          return jsonResponse(config, {});
        })
      })
    });
    const input = {
      startDate: new Date("2026-01-01T00:00:00Z"),
      endDate: 1769904000,
      scope: "EXTCD",
      download: true,
      includeUnpaid: false,
      includeEnshrined: true
    };
    await expect(client.exports.legacyDatevCsv({ ...input, endDate: 1 })).rejects.toBeInstanceOf(
      SevdeskConfigurationError
    );
    const result = await client.exports.legacyDatevCsv(input, { timeoutMs: 5000 });
    expect(calls[0]).toMatchObject({ method: "get", url: "/Export/datevCSV", timeout: 5000 });
    expect(calls[0]?.params).toEqual({
      startDate: 1767225600, endDate: 1769904000, scope: "EXTCD", Download: true,
      withUnpaidDocuments: false, withEnshrinedDocuments: true, enshrine: false
    });
    expect(result.json).toEqual({});
    expect(result.raw.data).toEqual({});
    await expect(client.exports.legacyDatevCsv(
      { ...input, confirmEnshrineDocuments: true },
      { retry: { attempts: 2, unsafe: true } }
    )).rejects.toMatchObject({ status: 503 });
    expect(calls).toHaveLength(2);
  });
});
