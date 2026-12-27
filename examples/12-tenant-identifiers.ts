import {
  CreditNoteBookingCategory,
  CreditNoteExpenseTaxRule,
  EInvoiceReferenceType,
  InvoiceType,
  SevdeskLookupNotFoundError,
  buildCreditNotePayload,
  buildInvoicePayload,
  createSevdeskClient,
  refs,
  taxes
} from "npmsevdesk";

const apiToken = process.env.SEVDESK_API_TOKEN;

if (!apiToken) {
  throw new Error("Set SEVDESK_API_TOKEN before running this example.");
}

const client = createSevdeskClient({ apiToken });

try {
  // Use the exact numbers assigned by your tenant, including any prefixes.
  const invoiceNumber = "INV-2024-0001";
  const customerNumber = "CUST-42";
  const contact = await client.lookup.findContact({ customerNumber });
  if (contact === undefined) {
    console.log("No contact uses that tenant customer number.");
  } else {
    console.log(contact.data.id, contact.data.customerNumber);
  }
  const listed = await client.invoices.list({ invoiceNumber, limit: 1 });
  console.log(listed.data[0]?.invoiceNumber, listed.data[0]?.semantic.invoiceType);

  // A custom invoice number still uses the standard invoice type RE.
  const payload = buildInvoicePayload({
    invoice: {
      invoiceDate: "01.01.2026",
      contact: refs.contact(42),
      contactPerson: refs.sevUser(7),
      currency: "EUR",
      invoiceType: InvoiceType.NORMAL,
      invoiceNumber,
      header: `Invoice ${invoiceNumber}`,
      tax: taxes.manual.sales({
        bookkeepingSystem: "2.0",
        taxRule: "standard_taxable"
      })
    },
    positions: [
      {
        name: "Consulting",
        quantity: 1,
        price: 100,
        taxRate: 19,
        unity: refs.unity(1)
      }
    ]
  });
  console.log(payload.invoice.invoiceType, payload.invoice.invoiceNumber);

  // Pair the purchase order number with its e-invoice reference type.
  const eInvoicePayload = buildInvoicePayload({
    invoice: {
      invoiceDate: "01.01.2026",
      contact: refs.contact(42),
      contactPerson: refs.sevUser(7),
      currency: "EUR",
      invoiceNumber: "INV-2024-0002",
      propertyIsEInvoice: true,
      customerInternalNote: "PO-2026-0815",
      einvoiceReference: EInvoiceReferenceType.PURCHASE_ORDER,
      propertyEInvoiceMail: "billing@example.com",
      // The XML needs the structured address and a payment method.
      addressName: "Example GmbH",
      addressStreet: "Example Street 1",
      addressZip: "01067",
      addressCity: "Dresden",
      paymentMethod: refs.paymentMethod(3),
      tax: taxes.manual.sales({
        bookkeepingSystem: "2.0",
        taxRule: "standard_taxable"
      })
    },
    positions: [
      {
        name: "Consulting",
        quantity: 1,
        price: 100,
        taxRate: 19,
        unity: refs.unity(1)
      }
    ]
  });
  console.log(
    eInvoicePayload.invoice.einvoiceReference,
    eInvoicePayload.invoice.customerInternalNote,
    eInvoicePayload.invoice.propertyEInvoiceMail
  );
  const creditNotePayload = buildCreditNotePayload({
    creditNote: {
      creditNoteDate: "01.01.2026",
      deliveryDate: "2026-01-01",
      contact: refs.contact(42),
      contactPerson: refs.sevUser(7),
      currency: "EUR",
      propertyIsEInvoice: true,
      propertyEInvoiceMail: "billing@example.com",
      // A commission credit note is an expense. To correct an invoice, use "underachievement"
      // with refSrcInvoice and the sales tax rule of that invoice.
      bookingCategory: CreditNoteBookingCategory.PROVISION,
      tax: taxes.manual.expense({
        bookkeepingSystem: "2.0",
        taxRule: CreditNoteExpenseTaxRule.DEDUCTIBLE_INPUT_TAX
      })
    },
    positions: [
      {
        name: "Consulting",
        quantity: 1,
        price: 100,
        taxRate: 19,
        unity: refs.unity(1)
      }
    ]
  });
  console.log(
    creditNotePayload.creditNote.propertyIsEInvoice,
    creditNotePayload.creditNote.propertyEInvoiceMail
  );
  console.log(listed.data[0]?.semantic.einvoiceReference);

  // The builders above run locally. This step updates an existing draft.
  if (process.env.SEVDESK_ALLOW_DOCUMENT_WRITES === "true") {
    await client.invoices.update(42, {
      propertyIsEInvoice: true,
      customerInternalNote: "PO-2026-0815",
      einvoiceReference: EInvoiceReferenceType.PURCHASE_ORDER,
      propertyEInvoiceMail: "billing@example.com"
    });
  }

  // Use the document type to look up the next formatted invoice number.
  const sequence = await client.sequences.next({
    objectType: "Invoice",
    type: InvoiceType.NORMAL
  });
  console.log(sequence.data.formatted, sequence.data.format);
} catch (error) {
  if (error instanceof SevdeskLookupNotFoundError) {
    console.error("Required object not found", error.resource);
  } else {
    throw error;
  }
} finally {
  client.dispose();
}
