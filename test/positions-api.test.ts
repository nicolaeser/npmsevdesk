import axios, { type InternalAxiosRequestConfig } from "axios";
import { describe, expect, it } from "vitest";
import {
  createSevdeskClient,
  refs,
  SevdeskConfigurationError,
  SevdeskResponseValidationError,
  type OrderPositionUpdateInput
} from "../src/index.js";
import { adapter, jsonResponse, requestJson, responseError } from "./helpers.js";

function fixture(reply: (request: InternalAxiosRequestConfig, index: number) => unknown) {
  const calls: InternalAxiosRequestConfig[] = [];
  const client = createSevdeskClient({
    apiToken: "test-token",
    retries: { unsafeOperations: true, attempts: 3, baseDelayMs: 1 },
    axiosInstance: axios.create({
      adapter: adapter((config) => {
        calls.push(config);
        return jsonResponse(config, reply(config, calls.length - 1));
      })
    })
  });
  return { client, calls, requests: () => calls.map((c) => `${c.method} ${c.url}`) };
}

const order = { id: "5", objectName: "Order" };
const position = { id: "007", objectName: "OrderPos", order, quantity: "1" };
const draft = { ...order, status: "100" };
const requestOptions = { timeoutMs: 1234, resourceVersion: "2.0" } as const;

describe("curated position and order collections", () => {
  it("uses each position endpoint's parent filter and preserves wire rows and pagination", async () => {
    const rows = [
      position,
      position,
      { id: 7, creditNote: { id: "6", objectName: "CreditNote" } },
      { id: 7, voucher: { id: "8", objectName: "Voucher" } }
    ];
    const { client, calls, requests } = fixture((_, index) => ({ objects: [rows[index]], total: 4 }));
    expect(client.bundles.orderPositions).toBe(client.orderPositions);
    const page = { limit: 1, offset: 2, countAll: true };
    const results = [
      await client.orders.listPositions("5", { ...page, embed: ["part", "unity"] }, requestOptions),
      await client.orderPositions.list({ ...page, order: refs.order(5) }, requestOptions),
      await client.creditNotes.listPositions(6, { ...page, embed: ["creditNote"] }, requestOptions),
      await client.vouchers.listPositions(8, { ...page, embed: ["accountDatev"] }, requestOptions)
    ];
    expect(requests()).toEqual([
      "get /Order/5/getPositions", "get /OrderPos", "get /CreditNotePos", "get /VoucherPos"
    ]);
    const queries = calls.map((c) => Object.fromEntries(new URL(axios.getUri(c)).searchParams));
    const paging = { limit: "1", offset: "2", countAll: "true" };
    expect(queries).toEqual([
      { ...paging, embed: "part,unity" },
      { ...paging, "order[id]": "5", "order[objectName]": "Order" },
      {
        ...paging, "creditNote[id]": "6", "creditNote[objectName]": "creditNote", embed: "creditNote"
      },
      { ...paging, "voucher[id]": "8", "voucher[objectName]": "Voucher", embed: "accountDatev" }
    ]);
    results.forEach((result, index) => {
      expect(result.data[0]?.id).toBe("7");
      expect(result.objects).toEqual([rows[index]]);
      expect(result.raw.data).toEqual(result.json);
      expect(result.json.objects).toEqual(result.objects);
      expect(result.pagination).toMatchObject({ returned: 1, total: 4, nextOffset: 3 });
      expect(calls[index]?.timeout).toBe(1234);
    });
  });
  it("omits both parent parameters when listing positions across documents", async () => {
    const { client, calls } = fixture(() => ({ objects: [], total: 0 }));
    await client.creditNotes.listPositions(undefined, { limit: 30 });
    await client.vouchers.listPositions(undefined, { limit: 30 });
    expect(calls.map((request) => request.params)).toEqual([{ limit: 30 }, { limit: 30 }]);
  });
  it("lists discounts and preserves each related object's identity", async () => {
    const discount = { id: 2, object: order, value: "12" };
    const related = [order, { id: 9, objectName: "Invoice" }];
    const { client, calls, requests } = fixture((_, index) => ({
      objects: index === 0 ? [discount] : related
    }));
    const discounts = await client.orders.listDiscounts(5, { embed: ["object"], limit: 5 });
    const relations = await client.orders.listRelatedObjects(5, {
      includeItself: true, sortByType: false, countAll: true
    });
    expect(requests()).toEqual(["get /Order/5/getDiscounts", "get /Order/5/getRelatedObjects"]);
    expect(calls[0]?.params).toEqual({ embed: ["object"], limit: 5 });
    expect(calls[1]?.params).toEqual({ includeItself: true, sortByType: false, countAll: true });
    expect(discounts.data).toEqual([{ ...discount, id: "2", objectName: "Discounts" }]);
    expect(discounts.raw.data.objects).toEqual([discount]);
    expect(relations.data).toEqual([order, { id: "9", objectName: "Invoice" }]);
    expect(relations.objects).toEqual(related);
    expect(relations.pagination.returned).toBe(2);
  });
  it("rejects malformed or mismatched rows and invalid options", async () => {
    const { client, calls } = fixture((_, index) => ({ objects: index === 0 ? {} : [{ ...position }] }));
    await expect(client.orders.listPositions(5, { limit: 0 })).rejects.toBeInstanceOf(
      SevdeskConfigurationError
    );
    await expect(client.vouchers.listPositions(0)).rejects.toBeInstanceOf(SevdeskConfigurationError);
    expect(calls).toHaveLength(0);
    await expect(client.orderPositions.list()).rejects.toBeInstanceOf(SevdeskResponseValidationError);
    await expect(client.orders.listPositions(6)).rejects.toBeInstanceOf(SevdeskResponseValidationError);
    await expect(client.orderPositions.get(8)).rejects.toBeInstanceOf(SevdeskResponseValidationError);
    await expect(client.creditNotes.listPositions(5)).rejects.toBeInstanceOf(
      SevdeskResponseValidationError
    );
    await expect(client.vouchers.listPositions(5)).rejects.toBeInstanceOf(
      SevdeskResponseValidationError
    );
  });
  it("checks list ownership and allows an unfiltered order position page", async () => {
    const { client, calls } = fixture((_, index) => [
      { objects: [position] },
      { objects: [{ id: 1, voucher: { id: 7, objectName: "Voucher" } }] },
      { objects: [{ id: 1, creditNote: { id: 7, objectName: "CreditNote" } }] },
      { objects: [{ id: 1 }] }
    ][index]);
    const all = await client.orderPositions.list();
    expect(calls[0]?.params).toEqual({});
    expect(all.data[0]?.id).toBe("7");
    await expect(client.vouchers.listPositions(8)).rejects.toThrow("Unexpected parent Voucher");
    await expect(client.creditNotes.listPositions(6)).rejects.toThrow("Unexpected parent CreditNote");
    await expect(client.orders.listRelatedObjects(5)).rejects.toThrow("related order object type");
  });
});

describe("draft order position mutations", () => {
  const readSteps = ["get /OrderPos/7", "get /Order/5"];
  it("writes editable fields only, then reloads the position with the same owner", async () => {
    const after = { ...position, quantity: "3" };
    const { client, calls, requests } = fixture((_, index) => [
      { objects: [position] }, { objects: [draft] }, {}, { objects: [after] }
    ][index]);
    const input = {
      quantity: 3, price: null, optional: false, part: refs.part("12"), unity: refs.unity(2),
      order: refs.order(9), id: 99
    };
    const result = await client.orderPositions.update("7", input, requestOptions);
    expect(requests()).toEqual([...readSteps, "put /OrderPos/7", "get /OrderPos/7"]);
    expect(requestJson(calls[2]!)).toEqual({
      quantity: 3, price: null, optional: false,
      part: { id: 12, objectName: "Part" }, unity: { id: 2, objectName: "Unity" }
    });
    for (const call of calls) {
      expect(call.timeout).toBe(1234);
      expect(call.headers.get("X-Version")).toBe("2.0");
    }
    expect(result.data).toMatchObject({
      order: { id: "5", status: "DRAFT" },
      before: { id: "7", quantity: "1" },
      receipt: { operationId: "updateOrderPosition", performed: true },
      position: { id: "7", quantity: "3" }
    });
    expect(result.steps.map((step) => step.operationId)).toEqual([
      "getOrderPositionById", "getOrderById", "updateOrderPosition", "getOrderPositionById"
    ]);
    expect(result.steps[0]?.data).toEqual([position]);
    expect(result.raw[3]?.data).toEqual({ objects: [after] });
    expect(result.toJSON()).toEqual(result.json);
  });
  it("requires explicit confirmation and returns deletion evidence", async () => {
    const { client, requests } = fixture((_, index) => [
      { objects: [position] }, { objects: [draft] }, { objects: [] }
    ][index]);
    await expect(client.orderPositions.delete(7, { confirm: false as true })).rejects.toBeInstanceOf(
      SevdeskConfigurationError
    );
    expect(requests()).toEqual([]);
    const deleted = await client.orderPositions.delete(7, { confirm: true });
    expect(requests()).toEqual([...readSteps, "delete /OrderPos/7"]);
    expect(deleted.data.receipt).toMatchObject({ operationId: "deleteOrderPos", performed: true });
    expect(deleted.data.before.id).toBe("7");
    expect(deleted.json).toEqual([{ objects: [position] }, { objects: [draft] }, { objects: [] }]);
  });
  it("rejects invalid patches before any request", async () => {
    const { client, calls } = fixture(() => ({}));
    const invalid: unknown[] = [
      {}, { price: NaN }, { positionNumber: 1.5 }, { taxRate: 120 },
      { order: refs.order(5) }, { name: 7 }, { optional: "false" }, { part: refs.unity(2) }
    ];
    for (const input of invalid) {
      await expect(client.orderPositions.update(7, input as OrderPositionUpdateInput))
        .rejects.toBeInstanceOf(SevdeskConfigurationError);
    }
    expect(calls).toHaveLength(0);
  });
  it.each([
    { row: { ...position, id: "8" }, parent: draft, expected: 1 },
    { row: { ...position, order: undefined }, parent: draft, expected: 1 },
    { row: { ...position, order: { ...order, objectName: "Invoice" } }, parent: draft, expected: 1 },
    { row: position, parent: { ...draft, id: "8" }, expected: 2 },
    { row: position, parent: { ...draft, status: "200" }, expected: 2 }
  ])("blocks unsafe deletes before writing ($expected reads)", async ({ row, parent, expected }) => {
    const { client, requests } = fixture((_, index) => ({ objects: [index === 0 ? row : parent] }));
    await expect(client.orderPositions.delete(7, { confirm: true })).rejects.toThrow();
    expect(requests()).toEqual(readSteps.slice(0, expected));
  });
  it.each(["update", "delete"] as const)("never retries an ambiguous %s", async (action) => {
    const { client, requests } = fixture((config, index) => {
      if (index >= 2) throw responseError(config, 503, {});
      return { objects: [index === 0 ? position : draft] };
    });
    const retry = { retry: { attempts: 3, unsafe: true } };
    const operation = action === "update"
      ? client.orderPositions.update(7, { price: 4 }, retry)
      : client.orderPositions.delete(7, { confirm: true }, retry);
    await expect(operation).rejects.toMatchObject({
      failedOperationId: action === "update" ? "updateOrderPosition" : "deleteOrderPos",
      partial: { before: { id: "7" }, order: { id: "5" } },
      retrySafe: false
    });
    expect(requests()).toEqual([...readSteps, `${action === "update" ? "put" : "delete"} /OrderPos/7`]);
  });
  it("retains the write receipt if the position changes owner during reload", async () => {
    const { client, requests } = fixture((_, index) => [
      { objects: [position] }, { objects: [draft] }, {},
      { objects: [{ ...position, order: { ...order, id: "8" } }] }
    ][index]);
    await expect(client.orderPositions.update(7, { name: "New" })).rejects.toMatchObject({
      failedOperationId: "getOrderPositionById",
      cause: expect.any(SevdeskResponseValidationError),
      partial: { before: { id: "7" }, receipt: { performed: true } }
    });
    expect(requests()).toEqual([...readSteps, "put /OrderPos/7", "get /OrderPos/7"]);
  });
});
