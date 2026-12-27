import { describe, expect, it } from "vitest";
import * as enumsEntry from "../src/enums-entry.js";
import * as publicApi from "../src/index.js";

const curatedEnumExports = [
  "InvoiceStatus",
  "OrderStatus",
  "VoucherStatus",
  "CreditNoteStatus",
  "ContactStatus",
  "CheckAccountStatus",
  "CheckAccountTransactionStatus",
  "PartStatus",
  "DocumentStatus",
  "ContactCategory",
  "InvoiceType",
  "InvoiceFromOrderPartialType",
  "OrderType",
  "VoucherType",
  "VoucherDirection",
  "SendType",
  "EInvoiceReferenceType",
  "BookingType",
  "CommunicationWayType",
  "CommunicationWayKeyName",
  "CreditNoteBookingCategory",
  "LegacyTaxType",
  "TaxRule",
  "CheckAccountType",
  "CheckAccountImportType",
  "ContactDepth",
  "ReminderEligibilityFailureReason",
  "SortDirection",
  "RecurringInterval",
  "VoucherRecurringInterval",
  "TextTemplateCategory",
  "TextTemplateTextType"
] as const;

describe("curated enum exports", () => {
  it("shares the entire enums entry point with the root", () => {
    for (const [name, value] of Object.entries(enumsEntry)) {
      expect(publicApi[name as keyof typeof enumsEntry], name).toBe(value);
    }
  });

  it.each(curatedEnumExports)("round-trips the keys and codes of %s", (name) => {
    const map: enumsEntry.EnumMap = enumsEntry[name];
    for (const [key, code] of Object.entries(map)) {
      expect(publicApi.resolveEnumValueStrict(map, key)).toBe(code);
      expect(publicApi.resolveEnumValueStrict(map, code)).toBe(code);
      const canonical = publicApi.enumName(map, code);
      expect(canonical && map[canonical]).toBe(code);
    }
    if (name === "ReminderEligibilityFailureReason") return;
    const numeric = typeof Object.values(map)[0] === "number";
    const future = publicApi.rawEnumCode(name, numeric ? 98765 : "FUTURE");
    const invalid = publicApi.rawEnumCode(name, numeric ? "98765" : 98765);
    expect(publicApi.resolveEnumValueStrict(map, future as never)).toBe(future.value);
    expect(() => publicApi.resolveEnumValueStrict(map, invalid as never)).toThrow(TypeError);
  });
});

describe("OpenAPI enum catalog", () => {
  const catalog = enumsEntry.openApiEnumCatalog;

  it("keeps each wire value unique within its field", () => {
    for (const [pointer, values] of Object.entries(catalog)) {
      expect(new Set<unknown>(values).size, pointer).toBe(values.length);
    }
  });

  it("keeps the documented tax rule strings separate from the numeric SDK rules", () => {
    const sales = Object.values(publicApi.SalesTaxRule).map(String);
    for (const model of [
      "Invoice", "InvoiceResponse", "Order", "OrderResponse", "OrderUpdate",
      "creditNote", "creditNoteResponse", "creditNoteUpdate"
    ] as const) {
      expect(catalog[`#/components/schemas/Model_${model}/properties/taxRule/properties/id/enum`])
        .toEqual(sales);
    }
    for (const model of ["Voucher", "VoucherResponse", "VoucherUpdate"] as const) {
      expect(catalog[`#/components/schemas/Model_${model}/properties/taxRule/properties/id/enum`])
        .toEqual(["1", "2", "3", "4", "5", "11"]);
    }
  });

  it("exposes the voucher schema intervals and the current communication filters", () => {
    const intervals = Object.values(publicApi.VoucherRecurringInterval);
    for (const model of ["Voucher", "VoucherResponse"] as const) {
      expect(catalog[`#/components/schemas/Model_${model}/properties/recurringInterval/enum`])
        .toEqual(intervals);
    }
    expect(catalog["#/paths/~1CommunicationWay/get/parameters/2/schema/enum"])
      .toEqual(["PHONE", "EMAIL", "WEB", "MOBILE"]);
    expect(catalog["#/paths/~1CommunicationWay/get/parameters/3/schema/enum"]).toEqual(["0", "1"]);
  });
});
