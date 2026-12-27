import { expectTypeOf } from "vitest";
import { expectRejectedCall } from "./type-assertions.js";
import {
  BookkeepingSystem,
  CreditNoteExpenseTaxRule,
  EuConsumerTaxation,
  ExpenseTaxRule,
  resolveTaxSelection,
  SaleProduct,
  SalesTaxRule,
  SellerTaxScheme,
  taxes,
  TaxCustomerType,
  TaxRate,
  VoucherSalesTaxRule,
  type ExpenseTaxRuleValue,
  type SalesTaxRuleValue,
  type VoucherRevenueTaxRuleValue,
  type SevdeskClient,
  type CreditNoteExpenseTaxRuleValue,
  type CreditNoteFactoryInput,
  type GermanSaleDecision,
  type GermanSaleQuoteResult,
  type GermanSaleResolutionResult,
  type GermanSaleTaxInput,
  type InvoiceFactoryInput,
  type VoucherFactoryInput
} from "../src/index.js";
import { refs } from "../src/types/references.js";

declare const client: SevdeskClient;
const france = { code: "FR", ...refs.country(33) } as const;

const currentSales = resolveTaxSelection(
  taxes.revenue.domestic({ rate: TaxRate.STANDARD_19 }),
  BookkeepingSystem.CURRENT
);
const currentExpense = resolveTaxSelection(
  taxes.expense.deductible({ rate: TaxRate.STANDARD_19 }),
  BookkeepingSystem.CURRENT
);
const currentOss = resolveTaxSelection(
  taxes.revenue.ossElectronicService({ destinationCountry: france, rate: 20 }),
  BookkeepingSystem.CURRENT
);

expectRejectedCall(taxes.revenue.ossElectronicService, { destinationCountry: "FR", rate: 20 });

const inheritedInvoice = {
  invoice: {
    invoiceDate: "2026-07-31",
    contact: refs.contact(1),
    contactPerson: refs.sevUser(2),
    currency: "EUR",
    tax: currentSales
  },
  positions: [{ quantity: 1, price: 100, unity: refs.unity(1) }]
} satisfies InvoiceFactoryInput;

const inheritedVoucher = {
  voucher: {
    voucherDate: "2026-07-31",
    creditDebit: "expense",
    tax: currentExpense
  },
  positions: [{ net: true, sumNet: 100, accountDatev: refs.accountDatev(1) }]
} satisfies VoucherFactoryInput;

const invalidInvoiceRule = {
  invoice: {
    invoiceDate: "2026-07-31",
    contact: refs.contact(1),
    contactPerson: refs.sevUser(2),
    currency: "EUR",
    tax: taxes.manual.expense({
      bookkeepingSystem: "2.0",
      taxRule: ExpenseTaxRule.DEDUCTIBLE_INPUT_TAX
    })
  },
  positions: [{ quantity: 1, price: 100, taxRate: 19, unity: refs.unity(1) }]
} as const;
expectTypeOf(invalidInvoiceRule).not.toExtend<InvoiceFactoryInput>();

const missingRawRate = {
  invoice: {
    invoiceDate: "2026-07-31",
    contact: refs.contact(1),
    contactPerson: refs.sevUser(2),
    currency: "EUR",
    tax: taxes.manual.sales({
      bookkeepingSystem: "2.0",
      taxRule: SalesTaxRule.STANDARD_TAXABLE
    })
  },
  positions: [{ quantity: 1, price: 100, unity: refs.unity(1) }]
} as const;
expectTypeOf(missingRawRate).not.toExtend<InvoiceFactoryInput>();

const invalidVoucherDirection = {
  voucher: {
    voucherDate: "2026-07-31",
    creditDebit: "expense",
    tax: taxes.manual.voucherRevenue({
      bookkeepingSystem: "2.0",
      taxRule: SalesTaxRule.STANDARD_TAXABLE
    })
  },
  positions: [{ net: true, sumNet: 100, taxRate: 19, accountDatev: refs.accountDatev(1) }]
} as const;
expectTypeOf(invalidVoucherDirection).not.toExtend<VoucherFactoryInput>();

const voucherPosition = { net: true, sumNet: 100, taxRate: 0, accountDatev: refs.accountDatev(1) } as const;
const euServiceVoucher = {
  voucher: {
    voucherDate: "2026-07-31",
    creditDebit: "revenue",
    tax: resolveTaxSelection(taxes.revenue.euB2bService(), BookkeepingSystem.CURRENT)
  },
  positions: [voucherPosition]
} satisfies VoucherFactoryInput;
const transitRevenue = {
  voucher: {
    voucherDate: "2026-07-31",
    creditDebit: "revenue",
    tax: taxes.manual.voucherRevenue({
      bookkeepingSystem: "2.0",
      taxRule: VoucherSalesTaxRule.NON_TAXABLE_EXPENSE
    })
  },
  positions: [voucherPosition]
} satisfies VoucherFactoryInput;
const transitExpense = {
  voucher: {
    voucherDate: "2026-07-31",
    creditDebit: "expense",
    tax: taxes.manual.expense({
      bookkeepingSystem: "2.0",
      taxRule: ExpenseTaxRule.NON_TAXABLE_REVENUE
    })
  },
  positions: [voucherPosition]
} satisfies VoucherFactoryInput;
void [euServiceVoucher, transitRevenue, transitExpense];
expectTypeOf<15 | 16 | 21 | 22>().toExtend<VoucherRevenueTaxRuleValue>();
expectTypeOf<16 | 22>().toExtend<ExpenseTaxRuleValue>();
expectTypeOf<15>().not.toExtend<ExpenseTaxRuleValue>();
expectTypeOf<21>().not.toExtend<ExpenseTaxRuleValue>();
expectTypeOf<15>().not.toExtend<SalesTaxRuleValue>();
expectTypeOf<16>().not.toExtend<SalesTaxRuleValue>();
expectTypeOf<22>().not.toExtend<SalesTaxRuleValue>();

const invalidResolvedOssVoucher = {
  voucher: {
    voucherDate: "2026-07-31",
    creditDebit: "revenue",
    tax: currentOss
  },
  positions: [{ net: true, sumNet: 100, accountDatev: refs.accountDatev(1) }]
} as const;
expectTypeOf(invalidResolvedOssVoucher).not.toExtend<VoucherFactoryInput>();

const creditNoteBase = {
  creditNoteDate: "2026-07-31",
  contact: refs.contact(1),
  contactPerson: refs.sevUser(2),
  currency: "EUR"
} as const;
const creditNotePosition = { quantity: 1, price: 10, unity: refs.unity(1) } as const;
const commission = {
  creditNote: { ...creditNoteBase, tax: currentExpense },
  positions: [creditNotePosition]
} satisfies CreditNoteFactoryInput;
const royalty = {
  creditNote: {
    ...creditNoteBase,
    bookingCategory: "ROYALTY_ASSIGNED",
    tax: taxes.manual.expense({
      bookkeepingSystem: "2.0",
      taxRule: CreditNoteExpenseTaxRule.REVERSE_CHARGE_13B_1_EU
    })
  },
  positions: [{ ...creditNotePosition, taxRate: 0 }]
} satisfies CreditNoteFactoryInput;
const correction = {
  creditNote: {
    ...creditNoteBase,
    bookingCategory: "UNDERACHIEVEMENT",
    refSrcInvoice: 77,
    tax: currentSales
  },
  positions: [creditNotePosition]
} satisfies CreditNoteFactoryInput;
void [commission, royalty, correction];
async function resolvedForEitherSystem() {
  const { data: tax } = await client.taxes.resolve(taxes.expense.deductible({ rate: 19 }));
  return client.creditNotes.create({
    creditNote: { ...creditNoteBase, tax },
    positions: [creditNotePosition]
  });
}
void resolvedForEitherSystem;
const commissionWithSalesRule = {
  creditNote: { ...creditNoteBase, bookingCategory: "PROVISION", tax: currentSales },
  positions: [creditNotePosition]
} as const;
expectTypeOf(commissionWithSalesRule).not.toExtend<CreditNoteFactoryInput>();
const correctionWithExpenseRule = {
  creditNote: {
    ...creditNoteBase,
    bookingCategory: "UNDERACHIEVEMENT",
    refSrcInvoice: 77,
    tax: currentExpense
  },
  positions: [creditNotePosition]
} as const;
expectTypeOf(correctionWithExpenseRule).not.toExtend<CreditNoteFactoryInput>();
expectTypeOf<CreditNoteExpenseTaxRuleValue>().toEqualTypeOf<9 | 10 | 12 | 13 | 14>();

const missingCreditNoteSource = {
  creditNote: {
    creditNoteDate: "2026-07-31",
    contact: refs.contact(1),
    contactPerson: refs.sevUser(2),
    currency: "EUR",
    bookingCategory: "UNDERACHIEVEMENT",
    tax: currentOss
  },
  positions: [{ quantity: 1, price: 10, unity: refs.unity(1) }]
} as const;
expectTypeOf(missingCreditNoteSource).not.toExtend<CreditNoteFactoryInput>();

const bareCuratedTax = {
  invoice: {
    invoiceDate: "2026-07-31",
    contact: refs.contact(1),
    contactPerson: refs.sevUser(2),
    currency: "EUR",
    tax: { bookkeepingSystem: "2.0", taxRule: SalesTaxRule.STANDARD_TAXABLE }
  },
  positions: [{ quantity: 1, price: 100, taxRate: 19, unity: refs.unity(1) }]
} as const;
expectTypeOf(bareCuratedTax).not.toExtend<InvoiceFactoryInput>();

clientSideVatEvidence({
  status: "valid",
  value: "FR12345678901",
  country: "FR",
  checkedAt: "2026-07-31T12:00:00.000Z",
  provider: "VIES"
});

expectRejectedCall(clientSideVatEvidence, { status: "valid", value: "FR12345678901" });

function clientSideVatEvidence(value: import("../src/index.js").VatIdEvidence): void {
  void value;
}

expectRejectedCall(client.taxes.resolveDigitalService, {
  sellerTaxScheme: SellerTaxScheme.SMALL_BUSINESS,
  customer: { type: "consumer", country: "DE" }
});

client.taxes.resolveSale({
  country: "NL",
  euConsumerTaxation: "oss-destination",
  effectiveDate: "2026-07-31"
});

expectRejectedCall(client.taxes.resolveSale, {
  country: "DE",
  customerType: "business",
  type: "company"
});

expectRejectedCall(client.taxes.resolveSale, { country: "NL", destinationRate: 21 });

const consumerWithVat = {
  country: "FR",
  customerType: TaxCustomerType.CONSUMER,
  vatId: { status: "invalid", value: "FR123" }
} as const;
expectRejectedCall(client.taxes.resolveSale, consumerWithVat);

expectRejectedCall(client.taxes.resolveSale, { country: "FR", vatId: { status: "not-checked" } });

expectRejectedCall(client.taxes.resolveSale, { country: "FR", vatEvidenceMaxAgeDays: 30 });

expectRejectedCall(client.taxes.resolveSale, {
  country: "FR",
  type: "company",
  vatId: { status: "unavailable" },
  vatEvidenceMaxAgeDays: 30
});

const consumerWithBusinessFallback = {
  country: "FR",
  type: "private",
  euBusinessWithoutVat: "tax-as-consumer",
  euConsumerTaxation: EuConsumerTaxation.OSS_DESTINATION
} as const;
expectRejectedCall(client.taxes.resolveSale, consumerWithBusinessFallback);

expectRejectedCall(client.taxes.resolveSale, {
  country: "FR",
  smallBusiness: true,
  euConsumerTaxation: EuConsumerTaxation.OSS_DESTINATION,
  destinationRate: 20
});

const smallBusinessWithVat = {
  country: "FR",
  customerType: TaxCustomerType.BUSINESS,
  smallBusiness: true,
  vatId: { status: "invalid" }
} as const;
expectRejectedCall(client.taxes.resolveSale, smallBusinessWithVat);

const validFrenchVat = {
  status: "valid",
  value: "FR12345678901",
  country: "FR",
  checkedAt: "2026-07-31T12:00:00.000Z",
  provider: "VIES"
} as const;

expectRejectedCall(client.taxes.resolveSale, {
  country: "FR",
  customerType: TaxCustomerType.BUSINESS,
  vatId: validFrenchVat,
  euConsumerTaxation: EuConsumerTaxation.OSS_DESTINATION
});

const validVatWithFallback = {
  country: "FR",
  type: "company",
  vatId: validFrenchVat,
  euBusinessWithoutVat: "fail"
} as const;
expectRejectedCall(client.taxes.resolveSale, validVatWithFallback);

client.taxes.resolveSale({
  country: "FR",
  type: "company",
  vatId: { status: "unavailable" },
  euBusinessWithoutVat: "tax-as-consumer",
  euConsumerTaxation: EuConsumerTaxation.OSS_DESTINATION
});

const datedFrenchRate = {
  countryCode: "FR",
  ratePercent: 20,
  kind: "standard",
  source: "application",
  version: "rates-2026-07",
  asOf: "2026-07-31"
} as const;

client.taxes.resolveSale({
  country: "FR",
  euConsumerTaxation: EuConsumerTaxation.OSS_DESTINATION,
  effectiveDate: "2026-07-31",
  rateLookup: datedFrenchRate
});

expectRejectedCall(client.taxes.resolveSale, {
  country: "FR",
  euConsumerTaxation: EuConsumerTaxation.OSS_DESTINATION,
  domesticTaxRate: 19
});

const undatedFrenchRate = {
  countryCode: "FR",
  ratePercent: 20,
  kind: "standard",
  source: "application",
  version: "rates-2026-07"
} as const;
const ossWithUndatedRate = {
  country: "FR",
  euConsumerTaxation: EuConsumerTaxation.OSS_DESTINATION,
  rateLookup: undatedFrenchRate
} as const;
expectRejectedCall(client.taxes.resolveSale, ossWithUndatedRate);

expectRejectedCall(client.taxes.resolveSale, {
  country: "FR",
  euConsumerTaxation: EuConsumerTaxation.OSS_DESTINATION,
  destinationRate: 20,
  rateLookup: datedFrenchRate
});

expectRejectedCall(client.taxes.resolveSale, {
  country: "FR",
  euConsumerTaxation: EuConsumerTaxation.OSS_DESTINATION,
  destinationRate: 20,
  rateSource: { getStandardRate: () => ({ ratePercent: 20, version: "test" }) }
});

expectRejectedCall(client.taxes.resolveSale, {
  country: "FR",
  euConsumerTaxation: EuConsumerTaxation.OSS_DESTINATION,
  rateLookup: datedFrenchRate,
  rateSource: { getStandardRate: () => ({ ratePercent: 20, version: "test" }) }
});

const canonicalSaleInput = {
  country: "NL",
  customerType: TaxCustomerType.CONSUMER,
  product: SaleProduct.ELECTRONIC_SERVICE,
  euConsumerTaxation: EuConsumerTaxation.OSS_DESTINATION,
  effectiveDate: "2026-07-31",
  destinationRate: 21
} satisfies GermanSaleTaxInput;
void canonicalSaleInput;

expectRejectedCall(client.taxes.resolveSale, {
  country: "DE",
  template: "german-saas",
  product: "electronic-service"
});

async function verifyCorrelatedSaleDecision(): Promise<void> {
  const sale = await client.taxes.resolveSale({ country: "US" });
  if (sale.decision.treatment === "non-domestic-service") {
    const rule: 17 = sale.decision.taxRule;
    const region: "NON_EU" = sale.decision.region;
    void rule;
    void region;
  }
}

async function verifyCorrelatedQuoteBasis(): Promise<void> {
  const gross = await client.taxes.quoteSale({
    country: "DE",
    price: 119,
    basis: "gross"
  });
  const showNet: false = gross.showNet;
  const net = await client.taxes.quoteSale({ country: "DE", price: 100 });
  const defaultShowNet: true = net.showNet;
  void showNet;
  void defaultShowNet;
}

declare const saleDecision: GermanSaleDecision;
if (saleDecision.reason === "domestic-sale") {
  const region: "DE" = saleDecision.region;
  const treatment: "domestic-sale" = saleDecision.treatment;
  const noOssChoice: undefined = saleDecision.euConsumerTaxation;
  void region;
  void treatment;
  void noOssChoice;
}
if (saleDecision.reason === "eu-b2c-reviewed-seller-country-taxation") {
  const region: "EU" = saleDecision.region;
  const choice: "seller-country" = saleDecision.euConsumerTaxation;
  const noDestinationRate: undefined = saleDecision.rateSource;
  void region;
  void choice;
  void noDestinationRate;
}
if (saleDecision.reason === "eu-b2b-intra-community-supply") {
  const zeroRate: 0 = saleDecision.defaultTaxRate;
  const rule: 3 = saleDecision.taxRule;
  void zeroRate;
  void rule;
}
if (saleDecision.reason === "eu-oss-electronic-service") {
  const choice: "oss-destination" = saleDecision.euConsumerTaxation;
  const dated: string = saleDecision.rateSource.asOf;
  const rateMatchesDecision: number = saleDecision.rateSource.ratePercent;
  void choice;
  void dated;
  void rateMatchesDecision;
}

type IntraCommunityResolution = Extract<
  GermanSaleResolutionResult,
  { readonly decision: { readonly reason: "eu-b2b-intra-community-supply" } }
>;
declare const correlatedResolution: IntraCommunityResolution;
const resolutionRate: 0 = correlatedResolution.data.defaultTaxRate;
const resolutionTreatment: "intra-community-supply" = correlatedResolution.data.treatment;
if (correlatedResolution.data.bookkeepingSystem === "2.0") {
  const rule: 3 = correlatedResolution.data.taxRule;
  void rule;
}
void resolutionRate;
void resolutionTreatment;

type OssGoodsQuote = Extract<
  GermanSaleQuoteResult<"gross">,
  { readonly decision: { readonly reason: "eu-oss-goods" } }
>;
declare const correlatedQuote: OssGoodsQuote;
const quoteTreatment: "oss-goods" = correlatedQuote.tax.treatment;
const quoteChoice: "oss-destination" = correlatedQuote.decision.euConsumerTaxation;
const quoteRateDate: string = correlatedQuote.evidence.rate.asOf;
const quoteShowNet: false = correlatedQuote.showNet;
void quoteTreatment;
void quoteChoice;
void quoteRateDate;
void quoteShowNet;

client.taxes.resolveDigitalService({
  sellerTaxScheme: SellerTaxScheme.SMALL_BUSINESS,
  smallBusinessTreatment: "section-19",
  customer: { type: "consumer", country: "DE" }
});

expectRejectedCall(client.taxes.listGuidance, { scope: "expense", accountNumber: 3400 });

expectRejectedCall(client.taxes.checkVoucherCompatibility, {
  direction: "expense",
  account: { ...refs.accountDatev(1), accountNumber: "3400" },
  taxRule: ExpenseTaxRule.DEDUCTIBLE_INPUT_TAX,
  taxRate: 19
});

async function verifyDiscriminatedVoucherCheck(): Promise<void> {
  const check = await client.taxes.checkVoucherCompatibility({
    direction: "expense",
    account: refs.accountDatev(1),
    taxRule: ExpenseTaxRule.DEDUCTIBLE_INPUT_TAX,
    taxRate: 19
  });
  if (check.data.compatible) {
    const noReasons: readonly [] = check.data.reasons;
    const account = check.data.guidance.account;
    void noReasons;
    void account;
  } else {
    const reason = check.data.reasons[0];
    void reason;
  }
}

void inheritedInvoice;
void inheritedVoucher;
void verifyDiscriminatedVoucherCheck;
void verifyCorrelatedSaleDecision;
void verifyCorrelatedQuoteBasis;
