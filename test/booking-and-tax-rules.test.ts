import axios, { type InternalAxiosRequestConfig } from "axios";
import { describe, expect, it } from "vitest";
import {
  BookingType,
  createSevdeskClient,
  ExpenseTaxRule,
  normalizeVoucher,
  refs,
  SalesTaxRule,
  SevdeskConfigurationError,
  taxes,
  TaxRule,
  VoucherSalesTaxRule,
  type SevdeskClient
} from "../src/index.js";
import { rateAllowedForRule, validateTaxDocument } from "../src/taxes/validation.js";
import { adapter, jsonResponse, requestJson } from "./helpers.js";

const booking = {
  type: BookingType.PARTIAL,
  checkAccount: refs.checkAccount(3)
} as const;
const linked = { ...booking, checkAccountTransaction: refs.checkAccountTransaction(4) } as const;

describe("booking amounts", () => {
  it.each([
    ["/Voucher/7/bookAmount", -119, (c: SevdeskClient) =>
      c.vouchers.book(7, { ...linked, amount: -119, date: "2026-12-14" })],
    ["/Voucher/7/bookAmount", 119, (c: SevdeskClient) =>
      c.vouchers.book(7, { ...booking, amount: 119, date: "2026-12-14" })],
    ["/Invoice/7/bookAmount", 119, (c: SevdeskClient) =>
      c.invoices.book(7, { ...linked, amount: 119, date: 1796079600 })],
    ["/CreditNote/7/bookAmount", -119, (c: SevdeskClient) =>
      c.creditNotes.book(7, { ...booking, amount: -119, date: 1796079600 })]
  ] as const)("sends %s with the amount %d as given", async (path, amount, book) => {
    const calls: InternalAxiosRequestConfig[] = [];
    const client = createSevdeskClient({
      apiToken: "test-token",
      axiosInstance: axios.create({
        adapter: adapter((config) => {
          calls.push(config);
          return jsonResponse(config, { objects: {} });
        })
      })
    });
    await book(client);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(path);
    expect(requestJson(calls[0]!)).toMatchObject({ amount, type: "N" });
  });
});

describe("tax rules from ReceiptGuidance", () => {
  it.each([
    ["15", "NON_TAXABLE_TAX"],
    ["16", "NON_TAXABLE_EXPENSE"],
    ["21", "REVERSE_CHARGE_18B"],
    ["22", "NON_TAXABLE_REVENUE"]
  ] as const)("names rule %s on a voucher", (id, name) => {
    const voucher = normalizeVoucher({
      id: "9",
      objectName: "Voucher",
      status: "100",
      taxRule: { id: id as never, objectName: "TaxRule" }
    });
    expect(voucher.semantic.taxRule).toEqual({ name, code: Number(id), known: true });
    expect(TaxRule[name]).toBe(Number(id));
  });

  it("keeps the rules in the direction sevdesk offers them for", () => {
    expect(Object.values(ExpenseTaxRule)).toContain(16);
    expect(Object.values(VoucherSalesTaxRule)).toEqual(expect.arrayContaining([15, 22]));
    for (const rule of [15, 16, 22]) expect(Object.values(SalesTaxRule)).not.toContain(rule);
    const expense = taxes.manual.expense({
      bookkeepingSystem: "2.0", taxRule: ExpenseTaxRule.NON_TAXABLE_EXPENSE
    });
    const revenue = taxes.manual.voucherRevenue({
      bookkeepingSystem: "2.0", taxRule: VoucherSalesTaxRule.NON_TAXABLE_REVENUE
    });
    const issues = (
      resource: "voucher" | "invoice",
      direction: "revenue" | "expense",
      tax: typeof expense | typeof revenue,
      rate = 0
    ) =>
      validateTaxDocument({ resource, direction, tax: { ...tax }, positionTaxRates: [rate] })
        .issues.map(({ code }) => code);
    expect(issues("voucher", "expense", expense)).toEqual([]);
    expect(issues("voucher", "revenue", revenue)).toEqual([]);
    expect(issues("voucher", "revenue", expense)).toEqual(["RULE_NOT_ALLOWED_FOR_DIRECTION"]);
    expect(issues("invoice", "revenue", revenue)).toEqual(["RULE_NOT_ALLOWED_FOR_DIRECTION"]);
    expect(issues("voucher", "revenue", revenue, 19)).toEqual(["RATE_NOT_ALLOWED_FOR_RULE"]);
    expect(() =>
      taxes.manual.sales({ bookkeepingSystem: "2.0", taxRule: 22 as never })
    ).toThrow(SevdeskConfigurationError);
  });

  it.each([12, 13, 14, 15, 16, 22])("allows only 0 percent for rule %d", (rule) => {
    expect([0, 7, 19].map((rate) => rateAllowedForRule(rule, rate))).toEqual([true, false, false]);
  });
});
