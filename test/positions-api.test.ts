import axios, { AxiosHeaders, type InternalAxiosRequestConfig } from "axios";
import { describe, expect, it } from "vitest";
import {
  createSevdeskClient,
  ExpenseTaxRule,
  fetchAll,
  matchVoucherPositionGuidance,
  paginate,
  rawEnumCode,
  readVoucherPositionAsset,
  RecurringInterval,
  refs,
  SevdeskConfigurationError,
  SevdeskResponseValidationError,
  taxes,
  VoucherRecurringInterval,
  VoucherType,
  type OrderPositionUpdateInput,
  type SevdeskClient
} from "../src/index.js";
import { operationCatalog, type OperationId } from "../src/raw.js";
import { createResult } from "../src/utils/result.js";
import { adapter, jsonResponse, requestJson, responseError } from "./helpers.js";

function fixture(
  reply: (request: InternalAxiosRequestConfig, index: number) => unknown,
  unsafeOperations = true
) {
  const calls: InternalAxiosRequestConfig[] = [];
  const client = createSevdeskClient({
    apiToken: "test-token",
    retries: { unsafeOperations, attempts: 3, baseDelayMs: 1 },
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

describe("invoice position pagination", () => {
  const row = { id: "007", objectName: "InvoicePos", invoice: { id: "42", objectName: "Invoice" } };

  it("preserves a null total on the wire and leaves a short page inconclusive", async () => {
    const wire = { objects: [row], total: null };
    const { client, calls, requests } = fixture(() => structuredClone(wire));
    const query = { limit: 50, offset: 0, countAll: true };
    const raw = await client.raw.invoice.getInvoicePositionsById({ path: { invoiceId: 42 }, query });
    const curated = await client.invoices.listPositions(42, query);

    expect(requests()).toEqual(["get /Invoice/42/getPositions", "get /Invoice/42/getPositions"]);
    for (const call of calls) {
      expect(new URL(axios.getUri(call)).search).toBe("?limit=50&offset=0&countAll=true");
      expect(call.data).toBeUndefined();
    }
    expect(raw.data).toEqual(wire.objects);
    expect(curated.data).toEqual([{ ...row, id: "7" }]);
    for (const result of [raw, curated]) {
      expect(result.pagination).toStrictEqual({ limit: 50, offset: 0, returned: 1 });
      expect(result.objects).toEqual(wire.objects);
      expect(result.json).toEqual(wire);
      expect(result.raw.data).toEqual(wire);
      expect(result.toJSON()).toEqual(wire);
    }
  });

  it("continues past a short page with a null total until the empty page", async () => {
    const { client, calls } = fixture((_, index) => ({
      objects: index === 0 ? [row] : [], total: null
    }));
    const result = await fetchAll((page) => client.invoices.listPositions(42, page), {
      limit: 50, maxPages: 2
    });
    expect(calls.map((call) => call.params)).toEqual([
      { limit: 50, offset: 0, countAll: true },
      { limit: 50, offset: 1, countAll: true }
    ]);
    expect(result.items.map((item) => item.id)).toEqual(["7"]);
    expect(result.pages[1]?.pagination).toStrictEqual({
      limit: 50, offset: 1, returned: 0, hasMore: false
    });
  });

  it.each([
    { count: "null", query: { countAll: true }, wire: { total: null } },
    { count: "omitted", query: {}, wire: {} }
  ])("rejects repeated positions with the total $count", async ({ query, wire }) => {
    const { client, calls } = fixture(() => ({ objects: [row], ...wire }));
    const pages = paginate(
      ({ limit, offset }) => client.invoices.listPositions(42, { limit, offset, ...query }),
      { limit: 1, maxPages: 2 }
    );
    const first = await pages.next();
    expect(first.value?.pagination).toStrictEqual({
      limit: 1, offset: 0, returned: 1, hasMore: true, nextOffset: 1
    });
    await expect(pages.next()).rejects.toMatchObject({
      name: "RangeError", message: expect.stringMatching(/repeat.*offset/i)
    });
    expect(calls.map((call) => call.params)).toEqual([
      { limit: 1, offset: 0, ...query },
      { limit: 1, offset: 1, ...query }
    ]);
  });

  it.each([0, "0"])("keeps an explicit zero total of %j", async (total) => {
    const { client } = fixture(() => ({ objects: [], total }));
    const result = await client.invoices.listPositions(42, { countAll: true });
    expect(result.pagination).toStrictEqual({ offset: 0, returned: 0, total: 0, hasMore: false });
    expect(result.json.total).toBe(total);
  });

  it.each([false, "", "null", "1.5", -1, 0.5, 2 ** 53])(
    "rejects a malformed total of %j",
    async (total) => {
      const { client } = fixture(() => ({ objects: [row], total }));
      await expect(client.invoices.listPositions(42, { countAll: true }))
        .rejects.toThrow(SevdeskResponseValidationError);
    }
  );

  it("keeps null totals invalid on other endpoints", async () => {
    const { client } = fixture(() => ({ objects: [], total: null }));
    await expect(client.invoices.list({ countAll: true }))
      .rejects.toThrow(SevdeskResponseValidationError);
    await expect(client.raw.invoicePos.getInvoicePos({ query: { countAll: true } }))
      .rejects.toThrow(SevdeskResponseValidationError);
    await expect(client.orders.list({ countAll: true }))
      .rejects.toThrow(SevdeskResponseValidationError);
    await expect(client.orderPositions.list({ order: refs.order(5), countAll: true }))
      .rejects.toThrow(SevdeskResponseValidationError);
    await expect(client.request({ method: "GET", path: "/CustomCollection" }))
      .rejects.toThrow(SevdeskResponseValidationError);
  });

  it("limits null totals to the four measured sublists", () => {
    const accepted = (Object.keys(operationCatalog) as OperationId[]).filter((operationId) => {
      const config = { headers: new AxiosHeaders() };
      try {
        createResult(jsonResponse(config, { objects: [], total: null }), undefined, operationId);
        return true;
      } catch (error) {
        expect(error).toBeInstanceOf(SevdeskResponseValidationError);
        return false;
      }
    });
    expect(accepted.sort()).toEqual([
      "getDiscounts", "getInvoicePositionsById", "getOrderPositionsById", "getRelatedObjects"
    ]);
  });
});

describe("order sublist pagination", () => {
  const rows = ["1", "2", "3"].map((id) => ({ id, objectName: "OrderPos", order }));
  type Page = { limit?: number; offset?: number; countAll?: boolean };

  describe.each([
    {
      path: "/Order/5/getPositions",
      objects: rows,
      pagination: { limit: 2, offset: 0, returned: 3, nextOffset: 3, hasMore: true },
      raw: (client: SevdeskClient, query: Page) =>
        client.raw.order.getOrderPositionsById({ path: { orderId: 5 }, query }),
      list: (client: SevdeskClient, query: Page) => client.orders.listPositions(5, query)
    },
    {
      path: "/Order/5/getDiscounts",
      objects: [],
      pagination: { limit: 2, offset: 0, returned: 0, hasMore: false },
      raw: (client: SevdeskClient, query: Page) =>
        client.raw.order.getDiscounts({ path: { orderId: 5 }, query }),
      list: (client: SevdeskClient, query: Page) => client.orders.listDiscounts(5, query)
    },
    {
      path: "/Order/5/getRelatedObjects",
      objects: [],
      pagination: { limit: 2, offset: 0, returned: 0, hasMore: false },
      raw: (client: SevdeskClient, query: Page) =>
        client.raw.order.getRelatedObjects({ path: { orderId: 5 }, query }),
      list: (client: SevdeskClient, query: Page) => client.orders.listRelatedObjects(5, query)
    }
  ])("$path", ({ path, objects, pagination, raw, list }) => {
    it.each([
      { count: "null", countAll: { countAll: true }, wire: { objects, total: null } },
      { count: "omitted", countAll: {}, wire: { objects } }
    ])("keeps the wire response when the total is $count", async ({ countAll, wire }) => {
      const { client, calls, requests } = fixture(() => structuredClone(wire));
      const query = { limit: 2, offset: 0, ...countAll };
      for (const result of [await raw(client, query), await list(client, query)]) {
        expect(result.data).toEqual(objects);
        expect(result.objects).toEqual(objects);
        expect(result.json).toStrictEqual(wire);
        expect(result.raw.data).toStrictEqual(wire);
        expect(result.toJSON()).toStrictEqual(wire);
        expect(result.pagination).toStrictEqual(pagination);
      }
      expect(requests()).toEqual([`get ${path}`, `get ${path}`]);
      expect(calls.map((call) => call.params)).toEqual([query, query]);
    });

    it.each([0, "0"])("keeps an explicit zero total of %j", async (total) => {
      const { client } = fixture(() => ({ objects: [], total }));
      const result = await list(client, { countAll: true });
      expect(result.pagination).toStrictEqual({ offset: 0, returned: 0, total: 0, hasMore: false });
      expect(result.json.total).toBe(total);
    });

    it.each([false, "", "null", "1.5", -1, 0.5, 2 ** 53])(
      "rejects a malformed total of %j",
      async (total) => {
        const { client } = fixture(() => ({ objects: [], total }));
        await expect(list(client, { countAll: true }))
          .rejects.toThrow(SevdeskResponseValidationError);
      }
    );
  });

  it("stops on repeated sublist rows while the filtered list pages through the order", async () => {
    const { client, requests } = fixture((config) => {
      const { limit, offset } = config.params;
      return config.url === "/OrderPos"
        ? { objects: rows.slice(offset, offset + limit), total: rows.length }
        : { objects: rows, total: null };
    });
    const pages = paginate((page) => client.orders.listPositions(5, page), { limit: 2 });
    expect((await pages.next()).value?.data).toHaveLength(3);
    await expect(pages.next()).rejects.toThrow(RangeError);
    const complete = await fetchAll(
      (page) => client.orderPositions.list({ order: refs.order(5), ...page }),
      { limit: 2 }
    );
    expect(complete.items.map((row) => row.id)).toEqual(["1", "2", "3"]);
    expect(complete.pages.map((page) => page.pagination.returned)).toEqual([2, 1]);
    expect(requests()).toEqual([
      "get /Order/5/getPositions", "get /Order/5/getPositions", "get /OrderPos", "get /OrderPos"
    ]);
  });
});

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
        ...paging, "creditNote[id]": "6", "creditNote[objectName]": "CreditNote", embed: "creditNote"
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
  it("uses the canonical credit note parent once and preserves raw caller values", async () => {
    const row = {
      id: "007", objectName: "CreditNotePos", creditNote: { id: "6", objectName: "CreditNote" }
    };
    const wire = { objects: [row], total: "1" };
    const { client, calls, requests } = fixture(() => wire);
    const result = await client.bundles.creditNotes.listPositions("6", { limit: 1000 });
    expect(requests()).toEqual(["get /CreditNotePos"]);
    expect(calls[0]?.params).toEqual({
      "creditNote[id]": 6, "creditNote[objectName]": "CreditNote", limit: 1000
    });
    expect(result.data).toEqual([{ ...row, id: "7" }]);
    expect(result.objects).toEqual([row]);
    expect(result.json).toEqual(wire);
    expect(result.raw.data).toEqual(wire);
    for (const value of ["creditNote", "CreditNote"]) {
      const query = { "creditNote[id]": 6, "creditNote[objectName]": value, limit: 10 };
      const raw = await client.raw.creditNotePos.getcreditNotePositions({ query });
      expect(raw.data).toEqual([row]);
      expect(raw.raw.config.params).toEqual(query);
    }
    expect(requests()).toEqual(Array(3).fill("get /CreditNotePos"));
    expect(calls.map((call) =>
      new URL(axios.getUri(call)).searchParams.getAll("creditNote[objectName]")
    )).toEqual([["CreditNote"], ["creditNote"], ["CreditNote"]]);
  });

  it("propagates a failed credit note position read without a fallback query", async () => {
    const { client, calls, requests } = fixture((config) => {
      throw responseError(config, 500, {});
    });
    await expect(client.creditNotes.listPositions(6, { limit: 10 }, { retry: false }))
      .rejects.toMatchObject({ status: 500 });
    expect(requests()).toEqual(["get /CreditNotePos"]);
    expect(calls[0]?.params).toEqual({
      "creditNote[id]": 6, "creditNote[objectName]": "CreditNote", limit: 10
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

describe("voucher position evidence", () => {
  const voucher = { id: "8", objectName: "Voucher" };
  const accountDatev = { id: "0042", objectName: "AccountDatev" };
  const guide = {
    accountDatevId: "42",
    accountNumber: "0070",
    accountName: "Example",
    allowedReceiptTypes: ["EXPENSE"],
    allowedTaxRules: [{ id: "9", name: "VORST_ABZ_AUFW", taxRates: ["NINETEEN"] }]
  };
  const purchase = {
    voucher: {
      voucherDate: "2026-07-30",
      creditDebit: "expense",
      tax: taxes.manual.expense({
        bookkeepingSystem: "2.0", taxRule: ExpenseTaxRule.DEDUCTIBLE_INPUT_TAX
      })
    },
    positions: [{ net: true, sumNet: 10, taxRate: 19, accountDatev: refs.accountDatev(42) }]
  } as const;

  it("only reads the position's own asset flag and never guesses from other fields", () => {
    for (const value of [true, "true", 1, "1", " TRUE "]) {
      expect(readVoucherPositionAsset({ isAsset: value })).toBe(true);
    }
    for (const value of [false, "false", 0, "0", " FALSE "]) {
      expect(readVoucherPositionAsset({ isAsset: value })).toBe(false);
    }
    for (const value of [undefined, null, "", " ", "yes", "no", "01", "2", 2, -1, [], {}, NaN]) {
      expect(readVoucherPositionAsset({ isAsset: value })).toBeUndefined();
    }
    for (const row of [
      null, undefined, true, "true", [], {}, Object.create({ isAsset: true }),
      { objectName: "Voucher", isAsset: true },
      { accountDatev: { ...accountDatev, isAsset: true }, comment: "GWG", sumNet: "1" }
    ]) {
      expect(readVoucherPositionAsset(row)).toBeUndefined();
    }
  });

  it("keeps unknown flags out of curated data and retains all original wire views", async () => {
    const objects = [
      { id: "01", voucher, accountDatev, isAsset: "false", net: "true" },
      { id: 2, voucher, isAsset: 1, net: "false" },
      { id: 3, voucher, isAsset: "future" },
      { id: 4, voucher, isAsset: null },
      { id: 5, voucher }
    ];
    const wire = { objects, total: "5" };
    const { client, requests } = fixture(() => structuredClone(wire));
    const result = await client.vouchers.listPositions(8, { embed: ["accountDatev"] });
    expect(result.data.map((row) => row.isAsset)).toEqual([false, true, undefined, undefined, undefined]);
    expect(result.data[0]).toMatchObject({ id: "1", objectName: "VoucherPos", net: true });
    expect(result.data[1]?.net).toBe(false);
    for (const row of result.data.slice(2)) expect(row).not.toHaveProperty("isAsset");
    expect(result.pagination).toMatchObject({ returned: 5, total: 5 });
    expect(result.objects).toEqual(objects);
    expect(result.json).toEqual(wire);
    expect(result.raw.data).toEqual(wire);
    expect(result.toJSON()).toEqual(wire);
    const raw = await client.raw.voucherPos.getVoucherPositions();
    expect(raw.data).toEqual(objects);
    expect(readVoucherPositionAsset(raw.data?.[0])).toBe(false);
    expect(requests()).toEqual(["get /VoucherPos", "get /VoucherPos"]);
  });

  it.each([
    [VoucherRecurringInterval.MONTHLY, "P0Y1M0W", "MONTHLY"],
    [RecurringInterval.MONTHLY, "P0Y1M", "MONTHLY"],
    ["monthly", "P0Y1M", "MONTHLY"],
    ["every-two-months", "P0Y2M", "EVERY_TWO_MONTHS"],
    [rawEnumCode("VoucherRecurringInterval", "P6Y0M0W"), "P6Y0M0W", "UNKNOWN"],
    [rawEnumCode("RecurringInterval", "P6Y"), "P6Y", "UNKNOWN"],
    [null, null, undefined]
  ] as const)("preserves voucher interval %j through Factory creation", async (input, code, name) => {
    const wire = {
      objects: { voucher: { ...voucher, status: "50", recurringInterval: code }, voucherPos: [] }
    };
    const { client, calls, requests } = fixture(() => structuredClone(wire));
    const result = await client.vouchers.create({
      ...purchase,
      voucher: { ...purchase.voucher, voucherType: VoucherType.RECURRING, recurringInterval: input }
    });
    expect(requests()).toEqual(["post /Voucher/Factory/saveVoucher"]);
    expect(requestJson(calls[0]!)).toEqual({
      voucher: {
        objectName: "Voucher", mapAll: true, voucherDate: "2026-07-30", creditDebit: "C",
        status: 50, voucherType: "RV", recurringInterval: code,
        taxRule: { id: 9, objectName: "TaxRule" }
      },
      voucherPosSave: [{ ...purchase.positions[0], objectName: "VoucherPos", mapAll: true }],
      voucherPosDelete: null
    });
    expect(result.data.voucher.semantic.recurringInterval).toEqual(
      name === undefined ? undefined : { name, code, known: name !== "UNKNOWN" }
    );
    expect(result.objects).toEqual(wire.objects);
    expect(result.json).toEqual(wire);
    expect(result.raw.data).toEqual(wire);
  });

  it("normalizes Factory responses independently of the submitted booleans", async () => {
    const wire = {
      objects: {
        voucher: { ...voucher, status: "50" },
        voucherPos: [{ isAsset: "0" }, { isAsset: "true" }, { isAsset: "future" }]
      }
    };
    const { client, calls, requests } = fixture(() => structuredClone(wire));
    const line = { net: true, sumNet: 10, taxRate: 19, accountDatev: refs.accountDatev(42) } as const;
    const result = await client.vouchers.create({
      voucher: {
        voucherDate: "2026-07-30",
        creditDebit: "expense",
        tax: taxes.manual.expense({
          bookkeepingSystem: "2.0", taxRule: ExpenseTaxRule.DEDUCTIBLE_INPUT_TAX
        })
      },
      positions: [{ ...line, isAsset: true }, { ...line, isAsset: false }, line]
    });
    expect(requests()).toEqual(["post /Voucher/Factory/saveVoucher"]);
    const saved = { ...line, objectName: "VoucherPos", mapAll: true };
    expect(requestJson(calls[0]!)).toEqual({
      voucher: {
        objectName: "Voucher", mapAll: true, voucherDate: "2026-07-30", creditDebit: "C",
        status: 50, voucherType: "VOU", taxRule: { id: 9, objectName: "TaxRule" }
      },
      voucherPosSave: [{ ...saved, isAsset: true }, { ...saved, isAsset: false }, saved],
      voucherPosDelete: null
    });
    expect(result.data.positions).toEqual([{ isAsset: false }, { isAsset: true }, {}]);
    expect(result.objects).toEqual(wire.objects);
    expect(result.json).toEqual(wire);
    expect(result.raw.data).toEqual(wire);
  });

  it("supports unwrapped legacy Factory responses and preserves false on input", async () => {
    const accountingType = refs.accountingType(42);
    const wire = {
      voucher: { ...voucher, status: "50" },
      voucherPos: [{ accountingType, net: " FALSE ", isAsset: "true" }]
    };
    const { client, calls } = fixture(() => structuredClone(wire));
    const line = { net: false, sumGross: 10, taxRate: 19, accountingType, isAsset: false } as const;
    const result = await client.vouchers.create({
      voucher: {
        voucherDate: "2026-07-30",
        creditDebit: "expense",
        tax: taxes.manual.expense({ bookkeepingSystem: "1.0", taxType: "DEFAULT" })
      },
      positions: [line]
    });
    expect(requestJson(calls[0]!)).toMatchObject({
      voucher: { taxType: "default" }, voucherPosSave: [line]
    });
    expect(result.data.positions).toEqual([{ accountingType, net: false, isAsset: true }]);
    expect(result.raw.data).toEqual(wire);
  });

  it.each([
    { row: null },
    { row: "future" },
    { row: [] },
    { row: { net: null, isAsset: null }, curated: { net: null } },
    { row: { net: "", isAsset: "" }, curated: { net: "" } },
    { row: { net: "future", isAsset: 2 }, curated: { net: "future" } },
    {
      row: { objectName: null, isAsset: "1", net: "0" },
      curated: { objectName: null, isAsset: true, net: false }
    },
    {
      row: { id: "007", objectName: "InvoicePos", isAsset: true, net: 1, future: { kept: null } },
      curated: {
        id: "007", objectName: "InvoicePos", isAsset: true, net: true, future: { kept: null }
      }
    },
    {
      row: { id: 7, objectName: "VoucherPos", isAsset: 0, sumNet: "10" },
      curated: { id: 7, objectName: "VoucherPos", isAsset: false, sumNet: "10" }
    }
  ])("returns the saved voucher for the Factory row $row", async ({ row, curated = row }) => {
    const wire = {
      objects: {
        voucher: { ...voucher, status: "50" },
        voucherPos: [row, { net: "1", isAsset: "1" }]
      }
    };
    const { client, requests } = fixture(() => structuredClone(wire));
    const result = await client.vouchers.create(purchase);
    expect(result.data.voucher.id).toBe("8");
    expect(result.data.positions).toStrictEqual([curated, { net: true, isAsset: true }]);
    expect(result.objects).toEqual(wire.objects);
    expect(result.json).toEqual(wire);
    expect(result.raw.data).toEqual(wire);
    expect(requests()).toEqual(["post /Voucher/Factory/saveVoucher"]);
  });

  it.each(["create", "listPositions"] as const)("reads only known net forms in %s", async (method) => {
    const unknown = [null, "", " ", " Future ", "01", 2, []];
    const nets = [true, 1, "1", "true", " TRUE ", false, 0, "0", "false", " False ", ...unknown];
    const rows = [...nets.map((net) => ({ id: 1, voucher, net })), { id: 1, voucher }];
    const wire = {
      objects: method === "create"
        ? { voucher: { ...voucher, status: "50" }, voucherPos: rows }
        : rows
    };
    const { client, calls } = fixture(() => structuredClone(wire));
    const result = method === "create"
      ? await client.vouchers.create(purchase)
      : await client.vouchers.listPositions(8);
    const data = "positions" in result.data ? result.data.positions : result.data;
    expect(data.slice(0, -1).map((row) => row.net)).toEqual([
      ...Array<boolean>(5).fill(true), ...Array<boolean>(5).fill(false), ...unknown
    ]);
    expect(data.at(-1)).not.toHaveProperty("net");
    expect(result.objects).toEqual(wire.objects);
    expect(result.json).toEqual(wire);
    expect(result.raw.data).toEqual(wire);
    expect(calls).toHaveLength(1);
  });

  it.each([
    { row: null, message: "invalid voucher position object" },
    { row: { id: 0, voucher }, message: "no valid voucher position id" },
    { row: { voucher }, message: "no valid voucher position id" },
    { row: { objectName: null, id: 1, voucher }, message: 'expected "VoucherPos"' },
    { row: { objectName: "InvoicePos", id: 1, voucher }, message: 'expected "VoucherPos"' },
    { row: { id: 1, voucher: { ...voucher, objectName: "Order" } }, message: "Expected a parent Voucher" }
  ])("still rejects the listed row $row", async ({ row, message }) => {
    const { client } = fixture(() => ({ objects: [row] }));
    await expect(client.vouchers.listPositions(8)).rejects.toThrow(message);
  });

  it("matches an embedded DATEV reference against expense guidance by unique id only", async () => {
    const wire = { objects: [guide] };
    const { client, calls, requests } = fixture((_, index) => index === 0
      ? { objects: [{ id: "1", voucher, accountDatev }] }
      : structuredClone(wire)
    );
    const positions = await client.vouchers.listPositions(8, { embed: ["accountDatev"] });
    const guidance = await client.taxes.listGuidance({ scope: "expense" });
    const row = positions.data[0]!;
    expect(matchVoucherPositionGuidance(row, guidance.data)).toMatchObject({
      matched: true,
      guidance: { account: { id: 42, number: "0070", name: "Example" }, rules: [{ id: 9 }] }
    });
    expect(row.isAsset).toBeUndefined();
    expect(matchVoucherPositionGuidance(row, [...guidance.data, ...guidance.data])).toEqual({
      matched: false, reason: "ACCOUNT_AMBIGUOUS"
    });
    expect(matchVoucherPositionGuidance({ accountDatev: refs.accountDatev(70) }, guidance.data))
      .toEqual({ matched: false, reason: "ACCOUNT_NOT_FOUND" });
    for (const bad of [refs.accountingType(42), ...["4.2e1", "42x", "0", 1.5, 2 ** 53].map(
      (id) => ({ ...accountDatev, id })
    )]) {
      expect(matchVoucherPositionGuidance({ accountDatev: bad }, guidance.data))
        .toEqual({ matched: false, reason: "INVALID_ACCOUNT_DATEV" });
    }
    expect(requests()).toEqual(["get /VoucherPos", "get /ReceiptGuidance/forExpense"]);
    expect(calls[0]?.params).toEqual({
      "voucher[id]": 8, "voucher[objectName]": "Voucher", embed: ["accountDatev"]
    });
    expect(guidance.json).toEqual(wire);
    expect(guidance.raw.data).toEqual(wire);
  });

  it("keeps legacy accounting types separate from DATEV guidance", async () => {
    const accountingType = { id: 42, objectName: "AccountingType" };
    const wire = { objects: [accountingType], total: "6" };
    const { client, calls, requests } = fixture((_, index) => [
      { objects: { version: "1.0" } }, wire,
      { objects: [{ id: "1", voucher, accountingType, isAsset: "1" }] }
    ][index]);
    const profile = await client.taxes.getProfile();
    expect(profile.data.bookkeepingSystem).toBe("1.0");
    const page = { limit: 1, offset: 2, countAll: true };
    const types = await client.vouchers.listAccountingTypes(page, requestOptions);
    expect(types.data).toEqual([{ id: "42", objectName: "AccountingType" }]);
    expect(types.pagination).toMatchObject({ returned: 1, total: 6, nextOffset: 3 });
    expect(types.objects).toEqual(wire.objects);
    expect(types.json).toEqual(wire);
    expect(types.raw.data).toEqual(wire);
    const positions = await client.vouchers.listPositions(8, { embed: ["accountingType"] });
    expect(positions.data[0]?.isAsset).toBe(true);
    expect(matchVoucherPositionGuidance(positions.data[0]!, [])).toEqual({
      matched: false, reason: "NO_ACCOUNT_DATEV"
    });
    expect(requests()).toEqual([
      "get /Tools/bookkeepingSystemVersion", "get /AccountingType", "get /VoucherPos"
    ]);
    expect(calls[1]?.params).toEqual(page);
    expect(calls[1]?.timeout).toBe(1234);
    expect(calls[1]?.headers.get("X-Version")).toBe("2.0");
  });

  it("rejects invalid legacy pagination and references", async () => {
    const { client, calls } = fixture((_, index) => ({
      objects: [index === 0 ? { id: 1, objectName: "AccountDatev" } : { id: 0 }]
    }));
    await expect(client.vouchers.listAccountingTypes({ limit: 0 }))
      .rejects.toBeInstanceOf(SevdeskConfigurationError);
    expect(calls).toHaveLength(0);
    await expect(client.vouchers.listAccountingTypes()).rejects.toThrow("AccountingType");
    await expect(client.vouchers.listAccountingTypes()).rejects.toThrow("accounting type id");
  });

  it("stops a legacy accounting type scan when the server ignores offset and countAll", async () => {
    const { client, calls, requests } = fixture((_, index) => {
      if (index > 1) throw new Error("Unexpected request");
      return { objects: [
        { id: 42, objectName: "AccountingType", extra: index },
        { id: 43, objectName: "AccountingType" }
      ] };
    });
    await expect(fetchAll((page) => client.vouchers.listAccountingTypes(page)))
      .rejects.toThrow(/repeat.*offset/i);
    expect(requests()).toEqual(["get /AccountingType", "get /AccountingType"]);
    expect(calls.map((call) => call.params)).toEqual([
      { limit: 100, offset: 0, countAll: true },
      { limit: 100, offset: 2, countAll: true }
    ]);
  });

  it("retries the legacy accounting type read without unsafe retries", async () => {
    const { client, requests } = fixture((config, index) => {
      if (index === 0) throw responseError(config, 503, {});
      return { objects: [{ id: 1 }] };
    }, false);
    const types = await client.vouchers.listAccountingTypes();
    expect(types.data).toEqual([{ id: "1", objectName: "AccountingType" }]);
    expect(requests()).toEqual(["get /AccountingType", "get /AccountingType"]);
  });

  it.each([
    { ...guide, accountDatevId: "1e2" },
    { ...guide, allowedTaxRules: [...guide.allowedTaxRules, { ...guide.allowedTaxRules[0], id: 9 }] }
  ])("rejects malformed or duplicate normalized guidance ids", async (row) => {
    const { client } = fixture(() => ({ objects: [row] }));
    await expect(client.taxes.listGuidance()).rejects.toBeInstanceOf(SevdeskResponseValidationError);
  });

  it.each([
    { objects: [], reason: "ACCOUNT_NOT_FOUND" },
    { objects: [guide, { ...guide, accountDatevId: 42 }], reason: "ACCOUNT_AMBIGUOUS" }
  ])("keeps $reason as a typed compatibility failure", async ({ objects, reason }) => {
    const { client } = fixture(() => ({ objects }));
    const result = await client.taxes.checkVoucherCompatibility({
      direction: "expense", account: refs.accountDatev(42),
      taxRule: ExpenseTaxRule.DEDUCTIBLE_INPUT_TAX, taxRate: 19
    });
    expect(result.data).toMatchObject({ compatible: false, reasons: [reason] });
    expect(result.data.guidance).toBeUndefined();
  });

  it.each([
    { accountNumber: " 0070 ", compatible: true },
    { accountNumber: "70", compatible: false },
    { accountNumber: "Example", compatible: false }
  ])("checks compatibility by exact account number $accountNumber", async (check) => {
    const { client } = fixture(() => ({ objects: [guide] }));
    const result = await client.taxes.checkVoucherCompatibility({
      direction: "expense", account: { accountNumber: check.accountNumber },
      taxRule: ExpenseTaxRule.DEDUCTIBLE_INPUT_TAX, taxRate: 19
    });
    expect(result.data.compatible).toBe(check.compatible);
    expect(result.data.guidance?.account.id).toBe(check.compatible ? 42 : undefined);
    expect(result.data.requested).toMatchObject({ accountNumber: check.accountNumber.trim() });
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
      quantity: 3, price: null, optional: false, part: refs.part("12"), unity: refs.unity(2)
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
      { order: refs.order(5) }, { quantity: 3, order: refs.order(9) }, { quantity: 3, id: 99 }, { name: 7 }, { optional: "false" }, { part: refs.unity(2) }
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
