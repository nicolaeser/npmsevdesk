import {
  CreditNoteBookingCategory,
  SevdeskLookupAmbiguityError,
  createSevdeskClient,
  refs,
  taxes,
  type SevdeskClient,
  type SevdeskIdInput
} from "npmsevdesk";

const apiToken = process.env.SEVDESK_API_TOKEN;
if (!apiToken) {
  throw new Error("Set SEVDESK_API_TOKEN before running this example.");
}

const client = createSevdeskClient({ apiToken });
try {
  // Read the company the token belongs to and translate its country ID.
  const { data: company } = await client.company.get();
  const { data: countries } = await client.countries.getTable();
  const countryId = company.addressCountry?.id;
  console.log({
    companyId: company.id,
    country: countryId === undefined ? undefined : countries.codeById[countryId],
    smallBusiness: company.smallSettlement
  });

  // sevdesk lists some codes several times. Unclear codes are refused one by one.
  console.log(countries.idByCode["GB"], countries.ambiguousCodes);
  const unitedKingdom = await client.countries.getByCode("GB");
  console.log(refs.country(Number(unitedKingdom.data.id)));

  // E-invoices need the ID of one of these payment methods.
  const methods = await client.paymentMethods.list();
  console.log(methods.data.map(({ id, name }) => ({ id, name })));
} catch (error) {
  if (error instanceof SevdeskLookupAmbiguityError) {
    console.error("sevdesk lists this country several times", error.criteria);
  } else {
    throw error;
  }
} finally {
  client.dispose();
}

// This orders a paid letter and cannot be undone. The SDK never repeats the request.
export async function postInvoice(
  client: SevdeskClient,
  invoiceId: SevdeskIdInput,
  options: { confirm: true }
) {
  // Any existing job means that a letter was already ordered.
  const existing = await client.invoices.listLetterJobs(invoiceId);
  if (existing.data.length > 0) return existing.data;
  // After an error here, check listLetterJobs before sending again.
  const sent = await client.invoices.sendByPost(invoiceId, options, { timeoutMs: 60_000 });
  return sent.data.letterJobs;
}

// This saves a draft. Repeat the delivery period and the tax rule of the invoice.
export async function creditInvoice(
  client: SevdeskClient,
  invoiceId: SevdeskIdInput,
  contactId: SevdeskIdInput,
  userId: SevdeskIdInput,
  unityId: SevdeskIdInput
) {
  const created = await client.creditNotes.create({
    creditNote: {
      creditNoteDate: "2026-12-14",
      bookingCategory: CreditNoteBookingCategory.UNDERACHIEVEMENT,
      refSrcInvoice: refs.invoice(invoiceId),
      deliveryDate: "2026-11-01",
      deliveryDateUntil: "2026-11-30",
      contact: refs.contact(contactId),
      contactPerson: refs.sevUser(userId),
      currency: "EUR",
      tax: taxes.manual.sales({ bookkeepingSystem: "2.0", taxRule: "standard_taxable" })
    },
    positions: [
      { name: "Refund", quantity: 1, price: 10, taxRate: 19, unity: refs.unity(unityId) }
    ]
  });
  return created.data.creditNote.id;
}
