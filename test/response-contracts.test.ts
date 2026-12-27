import axios from "axios";
import { describe, expect, it } from "vitest";
import {
  createSevdeskClient,
  normalizeCheckAccountStatus,
  normalizeTransactionStatus,
  SevdeskResponseValidationError,
  VoucherRecurringInterval
} from "../src/index.js";
import { adapter, jsonResponse } from "./helpers.js";

function fixture(body: unknown) {
  return createSevdeskClient({
    apiToken: "test-token",
    axiosInstance: axios.create({ adapter: adapter((config) => jsonResponse(config, body)) })
  });
}

describe("curated response contracts", () => {
  it("recognizes the voucher schema intervals and preserves the original reference IDs", async () => {
    const intervals = Object.entries(VoucherRecurringInterval);
    const wire = {
      objects: intervals.map(([, recurringInterval], index) => ({
        id: String(index + 1), status: "50", objectName: "Voucher", recurringInterval,
        taxRule: { id: "1", objectName: "TaxRule" }
      }))
    };
    const result = await fixture(structuredClone(wire)).vouchers.list();
    expect(result.data.map((voucher) => voucher.semantic.recurringInterval)).toEqual(
      intervals.map(([name, code]) => ({ name, code, known: true }))
    );
    expect(result.data[0]?.semantic.taxRule).toEqual({ name: "STANDARD_TAXABLE", code: 1, known: true });
    expect(result.data[0]?.taxRule?.id).toBe("1");
    expect(result.objects).toEqual(wire.objects);
    expect(result.json).toEqual(wire);
    expect(result.raw.data).toEqual(wire);
  });

  it("rejects malformed recurring interval objects", async () => {
    const client = fixture({
      objects: [{ id: "1", objectName: "Voucher", status: "50", recurringInterval: {} }]
    });
    await expect(client.vouchers.list()).rejects.toThrow(/voucher.recurringInterval/);
  });

  it.each([
    ["parts", "Part"],
    ["checkAccounts", "CheckAccount"],
    ["transactions", "CheckAccountTransaction"],
    ["users", "SevUser"],
    ["tags", "Tag"]
  ] as const)("checks the requested %s ID after normalization", async (bundle, objectName) => {
    const client = fixture({ objects: [{ id: "002", objectName }] });
    await expect(client[bundle].get(1)).rejects.toThrow(SevdeskResponseValidationError);
    const result = await client[bundle].get(2);
    expect(result.data.id).toBe("2");
    expect(result.objects?.[0]?.id).toBe("002");
  });

  it("checks invoice ownership when a position includes a parent", async () => {
    const row = { id: "5", objectName: "InvoicePos" };
    const client = fixture({
      objects: [row, { ...row, id: "6", invoice: { id: "002", objectName: "Invoice" } }]
    });
    await expect(client.invoices.listPositions(1)).rejects.toThrow(/parent Invoice/);
    const result = await client.invoices.listPositions(2);
    expect(result.data).toHaveLength(2);
    expect(result.data[1]?.invoice?.id).toBe("002");
  });

  it.each(["-12.340", -12.34])("normalizes amounts and retains the original %j", async (amount) => {
    const wire = { objects: [{ id: "1", objectName: "CheckAccountTransaction", amount }] };
    const client = fixture(wire);
    const result = await client.transactions.get(1);
    expect(result.data.amount?.toFixed(2)).toBe("-12.34");
    expect(result.objects).toEqual(wire.objects);
    expect(result.json).toEqual(wire);
    expect(result.raw.data).toEqual(wire);
    expect(result.toJSON()).toEqual(wire);
    expect((await client.transactions.list()).data[0]?.amount).toBe(-12.34);
  });

  it("normalizes numeric category IDs and discounts while keeping wire evidence", async () => {
    const contact = {
      id: "1", objectName: "Contact", status: "1000",
      category: { id: "99999", objectName: "Category" }, defaultDiscountAmount: "12.34"
    };
    const client = fixture({ objects: [contact] });
    const result = await client.contacts.get(1);
    expect(result.data.defaultDiscountAmount).toBe(12.34);
    expect(result.data.semantic.category).toEqual({ name: "UNKNOWN", code: 99999, known: false });
    expect(result.objects).toEqual([contact]);
    expect(result.raw.data).toEqual({ objects: [contact] });
  });

  it("omits a null contact discount without changing the wire response or explicit zero", async () => {
    const row = { id: "1", objectName: "Contact", status: "1000", defaultDiscountAmount: null };
    const wire = { objects: [row], total: "1" };
    const client = fixture(wire);
    const result = await client.contacts.list({ limit: 1, depth: "all", offset: 0, countAll: true });
    expect(result.raw.config.method).toBe("get");
    expect(result.raw.config.url).toBe("/Contact");
    expect(result.raw.config.params).toEqual({ limit: 1, depth: "1", offset: 0, countAll: true });
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).not.toHaveProperty("defaultDiscountAmount");
    expect(result.objects).toEqual(wire.objects);
    expect(result.json).toEqual(wire);
    expect(result.raw.data).toEqual(wire);
    expect(result.toJSON()).toEqual(wire);
    expect((await client.contacts.get(1)).data).not.toHaveProperty("defaultDiscountAmount");
    for (const defaultDiscountAmount of [0, "0.00"]) {
      const explicit = await fixture({ objects: [{ ...row, defaultDiscountAmount }] }).contacts.get(1);
      expect(explicit.data.defaultDiscountAmount).toBe(0);
    }
  });

  it("keeps a null transaction amount invalid", async () => {
    const client = fixture({ objects: [{ id: "1", amount: null }] });
    await expect(client.transactions.get(1)).rejects.toThrow(SevdeskResponseValidationError);
  });

  it("preserves small amounts and removes insignificant decimal padding", async () => {
    const result = await fixture({
      objects: [{ id: "1", amount: " +000.00000010 " }, { id: "2", amount: "000.00" }]
    }).transactions.list();
    expect(result.data.map((transaction) => transaction.amount)).toEqual([1e-7, 0]);
  });

  it.each([
    false, " ", "10 EUR", "1e2", "0x10", "0.1.1", "9007199254740992", "9007199254740990.99"
  ])(
    "rejects invalid monetary fields %j",
    async (value) => {
      const account = fixture({ objects: [{ id: "1", amount: value }] });
      const contact = fixture({
        objects: [{ id: "1", objectName: "Contact", status: "100", defaultDiscountAmount: value }]
      });
      await expect(account.transactions.get(1)).rejects.toThrow(SevdeskResponseValidationError);
      await expect(contact.contacts.get(1)).rejects.toThrow(SevdeskResponseValidationError);
    }
  );

  it("provides correlated status views without changing existing row status values", async () => {
    const client = fixture({ objects: [{ id: "1", status: "100" }] });
    const account = await client.checkAccounts.get(1);
    const transaction = await client.transactions.get(1);
    expect(account.data.status).toBe("100");
    expect(transaction.data.status).toBe("100");
    expect(normalizeCheckAccountStatus(account.data.status)).toEqual({
      status: "ACTIVE", statusCode: 100, statusKnown: true
    });
    expect(normalizeTransactionStatus(transaction.data.status)).toEqual({
      status: "CREATED", statusCode: 100, statusKnown: true
    });
    expect(normalizeTransactionStatus("9999")).toEqual({
      status: "UNKNOWN", statusCode: 9999, statusKnown: false
    });
    expect(() => normalizeCheckAccountStatus(false)).toThrow(SevdeskResponseValidationError);
  });
});

describe("wire collection contracts", () => {
  it("preserves DATEV progress as an array or a single state on raw and curated reads", async () => {
    const state = { current: 40, total: 100 };
    for (const objects of [state, [state], []]) {
      const wire = { objects };
      const client = fixture(wire);
      const raw = await client.raw.export.getProgress({ query: { hash: "hash-1" } });
      const curated = await client.exports.progress("hash-1");
      for (const result of [raw, curated]) {
        expect(result.raw.config.method).toBe("get");
        expect(result.raw.config.url).toBe("/Progress/getProgress");
        expect(result.raw.config.params).toEqual({ hash: "hash-1" });
        expect(result.data).toEqual(objects);
        expect(result.objects).toEqual(objects);
        expect(result.json).toEqual(wire);
        expect(result.raw.data).toEqual(wire);
        expect(result.toJSON()).toEqual(wire);
        if (!Array.isArray(objects)) expect(result.pagination).toBeUndefined();
      }
    }
    expect((await fixture({}).exports.progress("hash-1")).data).toBeUndefined();
  });

  it("rejects malformed progress states and keeps other reads array-only", async () => {
    for (const objects of [null, 40, {}, { current: 40 }, { current: "40", total: 100 }]) {
      await expect(fixture({ objects }).exports.progress("hash-1"))
        .rejects.toThrow(SevdeskResponseValidationError);
    }
    const client = fixture({ objects: { current: 40, total: 100 } });
    await expect(client.raw.invoice.getInvoiceById({ path: { invoiceId: 1 } }))
      .rejects.toThrow(SevdeskResponseValidationError);
    await expect(client.raw.contact.getContacts({})).rejects.toThrow(SevdeskResponseValidationError);
  });

  it("leaves a missing optional objects array undefined and preserves the JSON", async () => {
    const client = fixture({});
    const result = await client.raw.invoice.getInvoiceById({ path: { invoiceId: 1 } });
    expect(result.data).toBeUndefined();
    expect(result.objects).toBeUndefined();
    expect(result.json).toEqual({});
    expect(result.raw.data).toEqual({});
    await expect(client.invoices.get(1)).rejects.toThrow(SevdeskResponseValidationError);
    await expect(client.raw.invoice.getInvoices({})).rejects.toThrow(SevdeskResponseValidationError);
  });

  it("preserves both credit note update envelopes", async () => {
    const note = { id: "1", objectName: "CreditNote" };
    for (const json of [note, { objects: [note] }]) {
      const client = fixture(json);
      const result = await client.raw.creditNote.updatecreditNote({
        path: { creditNoteId: 1 },
        body: { header: "Updated" }
      });
      expect(result.data).toEqual("objects" in json ? json.objects : note);
      expect(result.json).toEqual(json);
      expect(result.raw.data).toEqual(json);
    }
  });

  it("keeps a short page inconclusive and never suggests a nonadvancing offset", async () => {
    const options = { limit: 100, offset: 7 };
    const short = await fixture({ objects: [{ id: "1" }] }).checkAccounts.list(options);
    expect(short.pagination).toEqual({ limit: 100, offset: 7, returned: 1 });
    const empty = await fixture({ objects: [], total: "8" }).checkAccounts.list(options);
    expect(empty.pagination).toEqual({ ...options, total: 8, returned: 0, hasMore: true });
    const end = await fixture({ objects: [] }).checkAccounts.list(options);
    expect(end.pagination).toEqual({ ...options, returned: 0, hasMore: false });
  });
});
