import axios, { type InternalAxiosRequestConfig } from "axios";
import { describe, expect, it } from "vitest";
import {
  BookingType,
  createSevdeskClient,
  ExpenseTaxRule,
  normalizeVoucher,
  refs,
  resolveTaxSelection,
  SevdeskConfigurationError,
  taxes,
  TaxRule,
  VoucherSalesTaxRule,
  type ExpenseTaxRuleValue,
  type SevdeskClient,
  type VoucherFactoryInput,
  type VoucherRevenueTaxRuleValue,
  type VoucherTaxCheckInput
} from "../src/index.js";
import { rateAllowedForRule, validateTaxDocument } from "../src/taxes/validation.js";
import { adapter, jsonResponse, requestJson } from "./helpers.js";

function fixture(objects: () => unknown) {
  const calls: InternalAxiosRequestConfig[] = [];
  const client = createSevdeskClient({
    apiToken: "test-token",
    axiosInstance: axios.create({
      adapter: adapter((config) => {
        calls.push(config);
        return jsonResponse(config, { objects: objects() });
      })
    })
  });
  return { client, calls };
}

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
    const { client, calls } = fixture(() => ({}));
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

  it("allows each rule only where sevdesk accepted it", () => {
    const allowed = (resource: "voucher" | "invoice", direction: "revenue" | "expense", rate = 0) =>
      [8, 9, 10, 15, 16, 17, 18, 19, 20, 21, 22].filter(
        (taxRule) =>
          validateTaxDocument({
            resource,
            direction,
            tax: { bookkeepingSystem: "2.0", taxRule },
            positionTaxRates: [rate]
          }).valid
      );
    expect(allowed("voucher", "revenue")).toEqual([15, 16, 17, 21, 22]);
    expect(allowed("voucher", "expense")).toEqual([8, 9, 10, 16, 22]);
    expect(allowed("voucher", "revenue", 19)).toEqual([]);
    expect(allowed("voucher", "expense", 19)).toEqual([8, 9]);
    expect(allowed("invoice", "revenue")).toEqual([17, 18, 19, 20, 21]);
    for (const taxRule of [15, 16, 22]) {
      expect(() =>
        taxes.manual.sales({ bookkeepingSystem: "2.0", taxRule: taxRule as never })
      ).toThrow(SevdeskConfigurationError);
    }
  });

  const revenue = (taxRule: VoucherRevenueTaxRuleValue) => ({
    creditDebit: "revenue" as const,
    tax: taxes.manual.voucherRevenue({ bookkeepingSystem: "2.0", taxRule })
  });
  const expense = (taxRule: ExpenseTaxRuleValue) => ({
    creditDebit: "expense" as const,
    tax: taxes.manual.expense({ bookkeepingSystem: "2.0", taxRule })
  });
  it.each([
    [21, "D", revenue(VoucherSalesTaxRule.REVERSE_CHARGE_18B)],
    [21, "D", {
      creditDebit: "revenue" as const,
      tax: resolveTaxSelection(taxes.revenue.euB2bService(), "2.0")
    }],
    [16, "D", revenue(VoucherSalesTaxRule.NON_TAXABLE_EXPENSE)],
    [16, "C", expense(ExpenseTaxRule.NON_TAXABLE_EXPENSE)],
    [22, "D", revenue(VoucherSalesTaxRule.NON_TAXABLE_REVENUE)],
    [22, "C", expense(ExpenseTaxRule.NON_TAXABLE_REVENUE)],
    [15, "D", revenue(VoucherSalesTaxRule.NON_TAXABLE_TAX)]
  ])("creates a voucher with rule %d and direction %s", async (id, creditDebit, voucher) => {
    const input = (taxRate: number) => ({
      voucher: { ...voucher, voucherDate: "2026-12-14", status: "open" },
      positions: [{ net: true, sumNet: 100, taxRate, accountDatev: refs.accountDatev(1) }]
    }) as unknown as VoucherFactoryInput;
    const { client, calls } = fixture(() => ({
      voucher: { id: "7", objectName: "Voucher", status: "100", creditDebit, taxRule: { id: String(id), objectName: "TaxRule" } },
      voucherPos: []
    }));
    const created = await client.vouchers.createWithAttachment(input(0));
    expect(calls.map(({ url }) => url)).toEqual(["/Voucher/Factory/saveVoucher"]);
    expect(requestJson(calls[0]!)).toMatchObject({
      voucher: { creditDebit, status: 100, taxRule: { id, objectName: "TaxRule" } },
      voucherPosSave: [{ taxRate: 0 }]
    });
    expect(created.data.created.voucher.semantic.taxRule).toMatchObject({ code: id, known: true });
    await expect(client.vouchers.createWithAttachment(input(19))).rejects.toThrow(
      SevdeskConfigurationError
    );
    expect(calls).toHaveLength(1);
  });

  it("leaves the choice per account to ReceiptGuidance", async () => {
    const rule = (id: number) => ({ id: String(id), name: `RULE_${id}`, taxRates: ["ZERO"] });
    const { client } = fixture(() => [
      {
        accountDatevId: 1, accountNumber: "1370", accountName: "Transit",
        allowedTaxRules: [rule(16), rule(22)], allowedReceiptTypes: ["REVENUE", "EXPENSE"]
      },
      {
        accountDatevId: 2, accountNumber: "4336", accountName: "EU services",
        allowedTaxRules: [rule(21)], allowedReceiptTypes: ["REVENUE"]
      }
    ]);
    const checks: readonly VoucherTaxCheckInput[] = [
      { direction: "revenue", taxRule: 16, accountNumber: "1370" },
      { direction: "expense", taxRule: 22, accountNumber: "1370" },
      { direction: "revenue", taxRule: 21, accountNumber: "4336" },
      { direction: "revenue", taxRule: 21, accountNumber: "1370" },
      { direction: "revenue", taxRule: 16, accountNumber: "4336" }
    ].map(({ accountNumber, ...check }) => ({
      ...check, taxRate: 0, account: { accountNumber }
    }) as VoucherTaxCheckInput);
    const results = [];
    for (const check of checks) {
      const { data } = await client.taxes.checkVoucherCompatibility(check);
      results.push(data.reasons);
    }
    expect(results).toEqual([[], [], [], ["TAX_RULE_NOT_ALLOWED"], ["TAX_RULE_NOT_ALLOWED"]]);
  });

  it.each([12, 13, 14, 15, 16, 21, 22])("allows only 0 percent for rule %d", (rule) => {
    expect([0, 7, 19].map((rate) => rateAllowedForRule(rule, rate))).toEqual([true, false, false]);
  });
});
