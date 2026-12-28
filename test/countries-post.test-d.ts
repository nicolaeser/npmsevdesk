import { expectTypeOf } from "vitest";
import {
  buildCreditNotePayload,
  refs,
  taxes,
  type CompanyResult,
  type CountryResult,
  type CountryTableResult,
  type CreditNoteFactoryPayload,
  type LetterJobListResult,
  type PaymentMethodListResult,
  type PostDispatchResult,
  type SevdeskClient,
  type SevdeskCountryTable,
  type SevdeskLetterJob,
  type TaxDestinationCountry
} from "../src/index.js";
import type {
  CompanyBundle,
  CountriesBundle,
  PaymentMethodsBundle
} from "../src/bundles-entry.js";
import type { SevdeskCompany, SevdeskCountry, SevdeskPaymentMethod } from "../src/types-entry.js";
import { expectRejectedCall } from "./type-assertions.js";

async function newReads(client: SevdeskClient) {
  const countries: CountriesBundle = client.bundles.countries;
  const company: CompanyBundle = client.bundles.company;
  const paymentMethods: PaymentMethodsBundle = client.bundles.paymentMethods;
  const table: CountryTableResult = await countries.getTable();
  expectTypeOf(table.data).toEqualTypeOf<SevdeskCountryTable>();
  expectTypeOf(table.data.idByCode["GB"]).toEqualTypeOf<string | undefined>();
  const one: CountryResult = await countries.getByCode("GB");
  expectTypeOf(one.data.code).toEqualTypeOf<string>();
  expectTypeOf<SevdeskCountry["code"]>().toEqualTypeOf<string | null>();
  const destinationCountry: TaxDestinationCountry = one.data;
  void destinationCountry;
  const own: CompanyResult = await company.get();
  expectTypeOf(own.data).toEqualTypeOf<SevdeskCompany>();
  expectTypeOf(own.data.smallSettlement).toEqualTypeOf<boolean | undefined>();
  expectTypeOf(own.data.id).toEqualTypeOf<string>();
  const methods: PaymentMethodListResult = await paymentMethods.list({ limit: 10 });
  expectTypeOf(methods.data).toEqualTypeOf<readonly SevdeskPaymentMethod[]>();
  expectRejectedCall(paymentMethods.list, { embed: ["sevClient"] });
}

async function post(client: SevdeskClient) {
  for (const bundle of [client.invoices, client.creditNotes, client.orders]) {
    const jobs: LetterJobListResult = await bundle.listLetterJobs(1, {
      signal: new AbortController().signal
    });
    expectTypeOf(jobs.data).toEqualTypeOf<readonly SevdeskLetterJob[]>();
    expectTypeOf(jobs.data[0]!.statusMsg).toEqualTypeOf<unknown>();
  }
  const sent: PostDispatchResult = await client.invoices.sendByPost(1, { confirm: true });
  expectTypeOf(sent.data.letterJobs).toEqualTypeOf<readonly SevdeskLetterJob[]>();
  expectRejectedCall(client.invoices.sendByPost, 1);
  expectRejectedCall(client.creditNotes.sendByPost, 1, {});
  expectRejectedCall(client.orders.sendByPost, 1, { confirm: false });
}

function creditNoteSource(client: SevdeskClient) {
  const creditNote = {
    creditNoteDate: "2026-12-14",
    contact: refs.contact(1),
    contactPerson: refs.sevUser(2),
    currency: "EUR",
    bookingCategory: "UNDERACHIEVEMENT",
    tax: taxes.manual.sales({ bookkeepingSystem: "2.0", taxRule: 1 })
  } as const;
  const positions = [{ quantity: 1, price: 1, taxRate: 19, unity: refs.unity(1) }] as const;
  const legacy = buildCreditNotePayload({
    creditNote: { ...creditNote, refSrcInvoice: 77 },
    positions
  });
  expectTypeOf(legacy.creditNote.refSrcInvoice).toEqualTypeOf<number | undefined>();
  expectTypeOf<CreditNoteFactoryPayload["creditNote"]["refSrcInvoice"]>().toEqualTypeOf<
    number | undefined
  >();
  const referenced = buildCreditNotePayload({
    creditNote: { ...creditNote, refSrcInvoice: refs.invoice(77) },
    positions
  });
  expectTypeOf(referenced.creditNote.refSrcInvoice).toEqualTypeOf<
    { id: number; objectName: "Invoice" } | undefined
  >();
  void client.creditNotes.create({
    creditNote: {
      ...creditNote,
      refSrcInvoice: refs.invoice(77),
      deliveryDate: "2026-11-07",
      deliveryDateUntil: 1_796_558_400
    },
    positions
  });
  expectRejectedCall(client.creditNotes.create, {
    creditNote: { ...creditNote, refSrcInvoice: refs.order(77) },
    positions
  });
}

void [newReads, post, creditNoteSource];
