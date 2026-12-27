import {
  InvoiceType,
  RecurringInterval,
  buildInvoicePayload,
  createSevdeskClient,
  formatSevdeskDate,
  refs,
  taxes
} from "npmsevdesk";

const apiToken = process.env.SEVDESK_API_TOKEN;

if (!apiToken) {
  throw new Error("Set SEVDESK_API_TOKEN before running this example.");
}

const client = createSevdeskClient({ apiToken });

try {
  const invoiceDate = formatSevdeskDate();

  // Look up numbering, users and templates in parallel.
  const [nextCustomerNumber, users, invoiceNumber, template] = await Promise.all([
    client.contacts.nextCustomerNumber(),
    client.users.list({ limit: 1, countAll: true }),
    client.sequences.next({ objectType: "Invoice", type: InvoiceType.NORMAL }),
    client.layout.findTemplate({ type: "Invoice", name: "Standard" })
  ]);
  console.log(nextCustomerNumber.data, users.data[0]?.id);
  console.log(invoiceNumber.data.formatted, invoiceNumber.data.format);
  console.log(template?.id);

  // Prepare a monthly invoice locally without creating a recurring charge.
  const recurring = buildInvoicePayload({
    invoice: {
      invoiceDate,
      contact: refs.contact(42),
      contactPerson: refs.sevUser(7),
      currency: "EUR",
      invoiceType: InvoiceType.RECURRING,
      accountIntervall: RecurringInterval.MONTHLY,
      accountNextInvoice: new Date(),
      tax: taxes.manual.sales({
        bookkeepingSystem: "2.0",
        taxRule: "standard_taxable"
      })
    },
    positions: [
      {
        name: "Recurring fee",
        quantity: 1,
        price: 10,
        taxRate: 19,
        unity: refs.unity(1)
      }
    ]
  });
  console.log(recurring.invoice.invoiceType, recurring.invoice.accountNextInvoice);

  // A short page can still have an unknown total even with countAll enabled.
  const positions = await client.invoices.listPositions(42, {
    limit: 50,
    countAll: true,
    embed: ["part", "unity"]
  });
  const { returned, total } = positions.pagination;
  console.log("Positions on this page", returned, "Total", total ?? "unknown");

  // This can change the first line's price and permanently lock the invoice.
  if (process.env.SEVDESK_ALLOW_DOCUMENT_WRITES === "true") {
    const invoiceId = 42;
    const first = positions.data[0];
    if (first?.id !== undefined) {
      await client.invoices.updatePosition(Number(first.id), { price: 25 });
    }
    await client.invoices.enshrine(invoiceId);
  }
} finally {
  client.dispose();
}
