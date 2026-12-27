import {
  LayoutLanguage,
  LayoutPayPalMode,
  PartStatus,
  createSevdeskClient,
  fileEnvelopeBytes,
  refs
} from "npmsevdesk";

const apiToken = process.env.SEVDESK_API_TOKEN;
if (!apiToken) {
  throw new Error("Set SEVDESK_API_TOKEN before running this example.");
}

const client = createSevdeskClient({ apiToken });

// Replace the sample IDs with records from your test tenant.
const invoiceId = 42;
const orderId = 77;
const partId = 91;

try {
  const [templates, letterpapers, parts] = await Promise.all([
    client.layout.listTemplates({ type: "Invoice" }),
    client.layout.listLetterpapers(),
    client.parts.list({ limit: 50, countAll: true, embed: ["category", "unity"] })
  ]);
  const named = await client.layout.findTemplate({ type: "Invoice", name: "Standard" });
  console.log(templates.data, letterpapers.data, named?.id);
  console.log(parts.data, parts.pagination);

  // Fetch the files and stock data in parallel.
  const [part, stock, pdf, xml] = await Promise.all([
    client.parts.get(partId),
    client.parts.getStock(partId),
    client.invoices.getPdf(invoiceId),
    client.invoices.getXml(invoiceId)
  ]);
  console.log(part.data.status, part.data.statusCode, stock.data);

  // A draft's file name can be just ".pdf", so choose a name before saving.
  const filename = pdf.data.filename === ".pdf" ? `invoice-${invoiceId}.pdf` : pdf.data.filename;
  console.log(filename, pdf.data.mimeType, fileEnvelopeBytes(pdf.data).length);
  console.log(xml.data);

  // Layout changes and rendering both write to the invoice.
  if (process.env.SEVDESK_ALLOW_DOCUMENT_WRITES === "true") {
    const template = templates.data[0];
    if (!template) throw new Error("The tenant has no invoice template.");
    const layout = await client.invoices.setLayout(invoiceId, {
      template: template.id,
      language: LayoutLanguage.GERMAN,
      payPal: LayoutPayPalMode.DISABLED
    });
    console.log(layout.data.applied.template.receipt.performed);
    console.log(layout.data.applied.language.value);
    const rendered = await client.invoices.render(invoiceId, {
      forceReload: true
    });
    console.log(rendered.data.kind, rendered.data.pdf.length);
  }

  // Creating an order PDF can commit the order.
  if (process.env.SEVDESK_ALLOW_ORDER_COMMIT === "true") {
    const orderPdf = await client.orders.getPdf(orderId, {
      confirmCommit: true,
      markAsDownloaded: false
    });
    console.log(orderPdf.data.filename);
  }

  // Reopening the invoice unlinks its payment transactions.
  if (process.env.SEVDESK_ALLOW_TRANSACTION_UNLINK === "true") {
    await client.invoices.resetToOpen(invoiceId, {
      confirmUnlinkTransactions: true
    });
  }

  // Create one part and change the price of the existing sample part.
  if (process.env.SEVDESK_ALLOW_PART_WRITES === "true") {
    const created = await client.parts.create({
      name: "Support plan",
      partNumber: `SUPPORT-${Date.now()}`,
      stock: 0,
      stockEnabled: false,
      unity: refs.unity(1),
      category: refs.category(3),
      taxRate: 19,
      status: PartStatus.ACTIVE,
      priceNet: 100
    });
    console.log(created.data.id, created.data.status);
    await client.parts.update(partId, { priceNet: 120 });
  }
} finally {
  client.dispose();
}
