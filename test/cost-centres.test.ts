import axios, { type InternalAxiosRequestConfig } from "axios";
import { describe, expect, it } from "vitest";
import {
  createSevdeskClient,
  refs,
  SevdeskConfigurationError,
  SevdeskLookupAmbiguityError,
  SevdeskLookupNotFoundError,
  SevdeskResponseValidationError
} from "../src/index.js";
import { adapter, jsonResponse, requestJson, responseError } from "./helpers.js";

const centre = { id: 8, objectName: "CostCentre", name: "R&D + Support", number: "008" };

function fixture(reply: (request: InternalAxiosRequestConfig) => unknown) {
  const calls: InternalAxiosRequestConfig[] = [];
  const client = createSevdeskClient({
    apiToken: "test-token",
    retries: { attempts: 2, baseDelayMs: 1, unsafeOperations: true },
    axiosInstance: axios.create({
      adapter: adapter((config) => {
        calls.push(config);
        return jsonResponse(config, reply(config), config.method === "delete" ? 204 : 200);
      })
    })
  });
  return { client, calls };
}

describe("cost centres", () => {
  it("normalizes the page and preserves the original response and request options", async () => {
    const json = { objects: [centre], total: "12" };
    const { client, calls } = fixture(() => json);
    expect(client.bundles.costCentres).toBe(client.costCentres);
    const page = await client.costCentres.list(
      { limit: 1, offset: 2, countAll: true },
      { timeoutMs: 3250, resourceVersion: "2.0" }
    );
    expect(calls[0]).toMatchObject({
      method: "get", url: "/CostCentre", timeout: 3250,
      params: { limit: 1, offset: 2, countAll: true }
    });
    expect(calls[0]?.headers.get("X-Version")).toBe("2.0");
    expect(page.pagination).toMatchObject({ returned: 1, total: 12, nextOffset: 3 });
    expect(page.data).toEqual([{ ...centre, id: "8" }]);
    expect(page.objects).toEqual(json.objects);
    expect(page.json).toEqual(json);
    expect(page.raw.data).toEqual(json);
    expect(page.toJSON()).toEqual(json);
  });

  it("resolves exact IDs, numbers and names across pages without guessing a detail route", async () => {
    const { client, calls } = fixture(({ params }) => ({
      objects: [params.offset === 0 ? { ...centre, id: "4", name: "Test", number: 8 } : centre],
      total: 2
    }));
    const byId = await client.costCentres.get("8", { timeoutMs: 4200 });
    expect(byId.data.id).toBe("8");
    expect(byId.pages).toHaveLength(2);
    expect(byId.pages[0]?.data[0]?.number).toBe("8");
    expect(byId.raw[1]?.data.objects[0]?.id).toBe(8);
    expect(calls.map((config) => [config.url, config.params.offset, config.timeout])).toEqual([
      ["/CostCentre", 0, 4200], ["/CostCentre", 1, 4200]
    ]);
    expect((await client.lookup.costCentre({ number: "008" })).data.id).toBe("8");
    expect((await client.lookup.findCostCentre({ name: "Test" }))?.data.id).toBe("4");
    expect(await client.lookup.findCostCentre({ number: "08" })).toBeUndefined();
    await expect(client.costCentres.get(7)).rejects.toBeInstanceOf(SevdeskLookupNotFoundError);
  });

  it("rejects ambiguous matches across pages, including findCostCentre", async () => {
    const { client } = fixture(({ params }) => ({
      objects: [{ ...centre, id: 1 + params.offset }], total: 2
    }));
    await expect(client.lookup.findCostCentre({ name: centre.name })).rejects.toBeInstanceOf(
      SevdeskLookupAmbiguityError
    );
  });

  it("sends only allowed form fields and requires explicit deletion", async () => {
    const { client, calls } = fixture(({ method }) => {
      if (method === "delete") return "";
      return { objects: method === "post" ? centre : [{ ...centre, color: "#112233" }] };
    });
    const created = await client.costCentres.create(centre);
    const updated = await client.costCentres.update("8", { color: "#112233" }, { timeoutMs: 1234 });
    const deleted = await client.costCentres.delete(8, { confirm: true });
    expect(calls.map(({ method, url }) => [method, url])).toEqual([
      ["post", "/CostCentre"], ["put", "/CostCentre/8"], ["delete", "/CostCentre/8"]
    ]);
    expect(calls[0]?.headers.getContentType()).toContain("application/x-www-form-urlencoded");
    expect(Object.fromEntries(new URLSearchParams(calls[0]?.data))).toEqual({
      name: centre.name, number: "008"
    });
    expect(calls[1]?.data).toBe("color=%23112233");
    expect(calls[1]?.timeout).toBe(1234);
    expect(created.data.id).toBe("8");
    expect(created.objects).toEqual(centre);
    expect(updated.data.color).toBe("#112233");
    expect(updated.raw.data).toEqual(updated.json);
    expect(deleted).toMatchObject({ performed: true, status: 204 });
  });

  it("rejects invalid input without dispatch", async () => {
    const { client, calls } = fixture(() => ({}));
    const { costCentres } = client;
    for (const action of [
      costCentres.get(0),
      costCentres.list({ limit: 0 }),
      costCentres.create({ name: " ", number: "1" }),
      costCentres.update(1, {} as never),
      costCentres.update(-2, { name: "Test" }),
      costCentres.delete(undefined as never, { confirm: true }),
      costCentres.delete(1, { confirm: false } as never),
      client.lookup.costCentre({ number: "7", name: "Test" } as never),
      client.lookup.findCostCentre({ name: "" }),
      client.vouchers.update(1, { costCentre: refs.contact(5) as never }),
      client.creditNotes.list({ costCentre: { objectName: "CostCentre" } as never })
    ]) {
      await expect(action).rejects.toBeInstanceOf(SevdeskConfigurationError);
    }
    expect(calls).toHaveLength(0);
  });

  it("rejects malformed or mismatched identities and malformed fields", async () => {
    for (const bad of [{ id: "0" }, { id: 9, objectName: "Contact" }, { id: 8, name: [] }]) {
      const { client } = fixture(() => ({ objects: [bad] }));
      await expect(client.costCentres.list()).rejects.toBeInstanceOf(SevdeskResponseValidationError);
    }
    const { client } = fixture(() => ({ objects: centre }));
    await expect(client.costCentres.update(7, { name: "Test" })).rejects.toBeInstanceOf(
      SevdeskResponseValidationError
    );
  });

  it("rejects an invalid embedded cost centre before a draft write", async () => {
    const { client, calls } = fixture(() => ({
      objects: [{
        id: "5", objectName: "Invoice", status: "100",
        costCentre: { id: "8", objectName: "Contact" }
      }]
    }));
    await expect(client.invoices.update(5, { costCentre: refs.costCentre(8) })).rejects.toMatchObject({
      failedOperationId: "getInvoiceById",
      cause: expect.any(SevdeskResponseValidationError)
    });
    expect(calls.map(({ method }) => method)).toEqual(["get"]);
  });

  it("never retries a write after an ambiguous error", async () => {
    const { client, calls } = fixture((config) => { throw responseError(config, 503, {}); });
    const options = { retry: { unsafe: true, attempts: 3 } };
    await expect(client.costCentres.create(centre, options)).rejects.toMatchObject({ status: 503 });
    await expect(client.costCentres.update(8, { number: "4" }, options)).rejects.toMatchObject({ status: 503 });
    await expect(client.costCentres.delete(8, { confirm: true }, options)).rejects.toMatchObject({ status: 503 });
    expect(calls.map((call) => call.method)).toEqual(["post", "put", "delete"]);
  });

  it.each([
    ["invoices", "Invoice", "100"],
    ["creditNotes", "CreditNote", "100"],
    ["vouchers", "Voucher", "50"]
  ] as const)("filters and assigns a cost centre to a draft through %s", async (bundle, objectName, status) => {
    const costCentre = refs.costCentre("8");
    const { client, calls } = fixture(({ url }) =>
      url === "/" + objectName
        ? { objects: [], total: 0 }
        : { objects: [{ id: "5", objectName, status, costCentre: centre }] }
    );
    await client[bundle].list({ costCentre });
    const query = new URL(axios.getUri(calls[0]!)).searchParams;
    expect(query.get("costCentre[id]")).toBe("8");
    expect(query.get("costCentre[objectName]")).toBe("CostCentre");
    const update = await client[bundle].update(5, { costCentre });
    expect(calls.slice(1).map(({ method, url }) => [method, url])).toEqual(
      ["get", "put", "get"].map((method) => [method, "/" + objectName + "/5"])
    );
    expect(requestJson(calls[2]!)).toEqual({ costCentre: { id: 8, objectName: "CostCentre" } });
    expect(update.data.before.costCentre).toEqual({ ...centre, id: "8" });
    expect(update.data.receipt.performed).toBe(true);
    expect(update.raw).toHaveLength(3);
  });
});
