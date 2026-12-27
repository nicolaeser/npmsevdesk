import { expectTypeOf } from "vitest";
import { expectRejectedCall } from "./type-assertions.js";
import {
  InvoiceStatus,
  type InvoiceStatusInput,
  TaxRule,
  rawEnumCode,
  resolveEnumValueStrict
} from "../src/enums/domain-enums.js";
import type {
  CheckAccountSelector,
  ContactCreateInput,
  FinalisingMarkSentDelivery,
  InvoiceFinalisingPlan,
  CreditNoteFactoryInput,
  InvoiceFactoryInput,
  InvoicePositionInput,
  StandardEmailDelivery,
  TaxConfiguration,
  VoucherFactoryInput,
  VoucherPosition20Input
} from "../src/bundles/types.js";
import { assertNonEmpty, buildDeliveryPayload, nonEmpty } from "../src/bundles/builders.js";
import { taxes } from "../src/taxes/presets.js";
import { refs } from "../src/types/references.js";

const invoice = {
  invoiceDate: "2026-07-30",
  contact: refs.contact(1),
  contactPerson: refs.sevUser(2),
  currency: "EUR",
  tax: taxes.manual.sales({
    bookkeepingSystem: "2.0",
    taxRule: TaxRule.STANDARD_TAXABLE
  })
} as const;

const invoicePosition = {
  quantity: 1,
  price: 100,
  taxRate: 19,
  unity: refs.unity(1)
} as const;

const validInvoice = {
  invoice: {
    ...invoice,
    status: InvoiceStatus.DRAFT,
    invoiceType: "normal"
  },
  positions: [invoicePosition]
} satisfies InvoiceFactoryInput;
void validInvoice;

const recurringInvoice = {
  invoice: {
    ...invoice,
    invoiceType: "WKR" as const,
    accountIntervall: "monthly" as const,
    accountNextInvoice: new Date("2026-09-01T12:00:00")
  },
  positions: [invoicePosition]
} satisfies InvoiceFactoryInput;
void recurringInvoice;

const eInvoiceReferenceInvoice = {
  invoice: {
    ...invoice,
    propertyIsEInvoice: true,
    customerInternalNote: "PO-4711",
    einvoiceReference: "purchase-order",
    propertyEInvoiceMail: "billing@example.com"
  },
  positions: [invoicePosition]
} satisfies InvoiceFactoryInput;
void eInvoiceReferenceInvoice;

const eInvoiceCreditNote = {
  creditNote: {
    creditNoteDate: "2026-07-30",
    contact: refs.contact(1),
    contactPerson: refs.sevUser(2),
    currency: "EUR",
    propertyIsEInvoice: true,
    propertyEInvoiceMail: "cn@example.com",
    tax: taxes.manual.expense({
      bookkeepingSystem: "2.0",
      taxRule: TaxRule.DEDUCTIBLE_INPUT_TAX
    })
  },
  positions: [invoicePosition]
} satisfies CreditNoteFactoryInput;
void eInvoiceCreditNote;

const futureEInvoiceReference: InvoiceFactoryInput["invoice"]["einvoiceReference"] = rawEnumCode(
  "EInvoiceReferenceType",
  "BT-15"
);
void futureEInvoiceReference;

expectTypeOf<"BT-15">().not.toExtend<InvoiceFactoryInput["invoice"]["einvoiceReference"]>();

const wrongDomainEInvoiceReference = rawEnumCode("SendType", "BT-15");
expectTypeOf(wrongDomainEInvoiceReference).not.toExtend<
  InvoiceFactoryInput["invoice"]["einvoiceReference"]
>();

const knownStatus: InvoiceFactoryInput["invoice"]["status"] = 100;
void knownStatus;

const futureStatus = rawEnumCode("InvoiceStatus", 150);
void (futureStatus satisfies InvoiceStatusInput);

const wrongDomainStatus = rawEnumCode("OrderStatus", 150);
expectTypeOf(wrongDomainStatus).not.toExtend<InvoiceStatusInput>();
expectRejectedCall(
  resolveEnumValueStrict<typeof InvoiceStatus, typeof wrongDomainStatus>,
  InvoiceStatus,
  wrongDomainStatus
);

const futureDelivery = buildDeliveryPayload({
  channel: "mark-sent",
  sendType: rawEnumCode("SendType", "NEW")
});
const retainedFutureCode: "NEW" = futureDelivery.sendType;
void retainedFutureCode;

expectTypeOf<150>().not.toExtend<InvoiceStatusInput>();

expectTypeOf<"norml">().not.toExtend<InvoiceFactoryInput["invoice"]["invoiceType"]>();

const emptyInvoice = { invoice, positions: [] } as const;
expectTypeOf(emptyInvoice).not.toExtend<InvoiceFactoryInput>();

const dynamicPositions: InvoicePositionInput[] = [invoicePosition];
const narrowedPositions = nonEmpty(dynamicPositions, "invoice positions");
void ({ invoice, positions: narrowedPositions } satisfies InvoiceFactoryInput);

assertNonEmpty(dynamicPositions, "invoice positions");
void ({ invoice, positions: dynamicPositions } satisfies InvoiceFactoryInput);

const organisation = {
  kind: "organisation",
  name: "Acme GmbH",
  category: "customer"
} satisfies ContactCreateInput;
void organisation;

const customTaxContact = {
  kind: "organisation",
  name: "Custom Tax GmbH",
  category: "customer",
  taxType: "custom",
  taxSet: refs.taxSet(42)
} satisfies ContactCreateInput;
void customTaxContact;

const invalidCustomTaxContact = {
  kind: "organisation",
  name: "Broken Tax GmbH",
  category: "customer",
  taxType: "custom"
} as const;
expectTypeOf(invalidCustomTaxContact).not.toExtend<ContactCreateInput>();

const person = {
  kind: "person",
  firstName: "Ada",
  lastName: "Lovelace",
  organisation: refs.contact(1),
  category: "customer"
} satisfies ContactCreateInput;
void person;

const invalidPerson = {
  kind: "person",
  firstName: "Ada",
  lastName: "Lovelace",
  name: "Analytical Engines Ltd",
  category: "customer"
} as const;
expectTypeOf(invalidPerson).not.toExtend<ContactCreateInput>();

const customLegacyTax = {
  bookkeepingSystem: "1.0",
  taxType: "custom",
  taxSet: refs.taxSet(42)
} satisfies TaxConfiguration;
void customLegacyTax;

const missingCustomTaxSet = {
  bookkeepingSystem: "1.0",
  taxType: "custom"
} as const;
expectTypeOf(missingCustomTaxSet).not.toExtend<TaxConfiguration>();

const netPosition = {
  taxRate: 19,
  net: true,
  sumNet: 100,
  accountDatev: refs.accountDatev(1)
} satisfies VoucherPosition20Input;
void netPosition;

const contradictoryAmount = {
  ...netPosition,
  sumGross: 119
} as const;
expectTypeOf(contradictoryAmount).not.toExtend<VoucherPosition20Input>();

const voucher20 = {
  voucher: {
    voucherDate: "2026-07-30",
    creditDebit: "expense",
    tax: taxes.manual.expense({
      bookkeepingSystem: "2.0",
      taxRule: TaxRule.DEDUCTIBLE_INPUT_TAX
    })
  },
  positions: [netPosition]
} satisfies VoucherFactoryInput;
void voucher20;

const wrongVoucherAccount = {
  voucher: {
    voucherDate: "2026-07-30",
    creditDebit: "expense",
    tax: taxes.manual.expense({
      bookkeepingSystem: "2.0",
      taxRule: TaxRule.DEDUCTIBLE_INPUT_TAX
    })
  },
  positions: [
    {
      taxRate: 19,
      net: true,
      sumNet: 100,
      accountingType: refs.accountingType(1)
    }
  ]
} as const;
expectTypeOf(wrongVoucherAccount).not.toExtend<VoucherFactoryInput>();

const accountSelector = { iban: "DE00000000000000000001" } satisfies CheckAccountSelector;
void accountSelector;

const emptySelector = {} as const;
expectTypeOf(emptySelector).not.toExtend<CheckAccountSelector>();

const standardEmail = {
  channel: "email",
  toEmail: "customer@example.test",
  subject: "Document",
  text: "Attached"
} satisfies StandardEmailDelivery;
void standardEmail;

const invalidStandardEmail = { ...standardEmail, sendXml: true } as const;
expectTypeOf(invalidStandardEmail).not.toExtend<StandardEmailDelivery>();

const draftDelivery = {
  channel: "mark-sent",
  sendDraft: true
} as const;
expectTypeOf(draftDelivery).not.toExtend<FinalisingMarkSentDelivery>();

const validFinalisingPlan = {
  delivery: { channel: "mark-sent" },
  enshrine: true
} satisfies InvoiceFinalisingPlan;
void validFinalisingPlan;

const emptyFinalisingPlan = {} as const;
expectTypeOf(emptyFinalisingPlan).not.toExtend<InvoiceFinalisingPlan>();

const enshrineOnlyFinalisingPlan = { enshrine: true } as const;
expectTypeOf(enshrineOnlyFinalisingPlan).not.toExtend<InvoiceFinalisingPlan>();

const falseOnlyFinalisingPlan = { enshrine: false } as const;
expectTypeOf(falseOnlyFinalisingPlan).not.toExtend<InvoiceFinalisingPlan>();

const referencedPart = refs.part(1);
const referencedCostCentre = refs.costCentre(2);
void [referencedPart, referencedCostCentre];
