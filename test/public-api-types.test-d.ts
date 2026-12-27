import { expectTypeOf } from "vitest";
import { expectRejectedCall } from "./type-assertions.js";
import {
  createSevdeskClient,
  rawEnumCode,
  refs,
  taxes,
  type CreatedInvoice,
  type ExportConfig,
  type ExportJobDownloadInfo,
  type FileEnvelope,
  type OperationData,
  type SevdeskClient,
  type SevdeskInvoice
} from "../src/index.js";

declare const client: SevdeskClient;

async function verifyCuratedAndRawContracts(): Promise<void> {
  const curated = await client.invoices.list({ status: "open" });
  const curatedInvoices: readonly SevdeskInvoice[] = curated.data;
  const invoice = curatedInvoices[0];
  if (invoice?.statusKnown && invoice.status === "OPEN") {
    const correlatedCode: 200 = invoice.statusCode;
    void correlatedCode;
  }
  const invoiceType = invoice?.semantic.invoiceType;
  if (invoiceType?.known && invoiceType.name === "NORMAL") {
    const correlatedTypeCode: "RE" = invoiceType.code;
    void correlatedTypeCode;
  }
  const eInvoiceReference = invoice?.semantic.einvoiceReference;
  if (eInvoiceReference?.known && eInvoiceReference.name === "PURCHASE_ORDER") {
    const correlatedReferenceCode: "BT-13" = eInvoiceReference.code;
    void correlatedReferenceCode;
  }
  const wireStatus: "50" | "100" | "200" | "500" | "750" | "1000" | undefined =
    curated.objects[0]?.status;
  void wireStatus;
  expectTypeOf<"OPEN">().not.toExtend<typeof wireStatus>();
  await client.invoices.list({
    status: rawEnumCode("InvoiceStatus", 4711)
  });
  expectRejectedCall(client.raw.invoice.getInvoices, { query: { status: "open" } });
  expectRejectedCall(client.invoices.list, { status: rawEnumCode("OrderStatus", 4711) });
  const custom = await client.request<
    { readonly objects: { readonly accepted: true } },
    { readonly value: string }
  >({
    method: "POST",
    path: "/FutureEndpoint",
    body: { value: "typed through AxiosResponse" }
  });
  const customBody: { readonly value: string } | undefined = custom.raw.config.data;
  void customBody;
  const payment = await client.payments.book(
    { kind: "invoice", id: 42, date: new Date() },
    {
      amount: 100,
      account: refs.checkAccount(7)
    }
  );
  const invoiceBooking: NonNullable<OperationData<"bookInvoice">> = payment.data.booking;
  void invoiceBooking;
  const createdInvoice = await client.invoices.createAndFinalize({
    invoice: {
      invoiceDate: "30.07.2026",
      contact: refs.contact(1),
      contactPerson: refs.sevUser(2),
      currency: "EUR",
      tax: taxes.manual.sales({
        bookkeepingSystem: "2.0",
        taxRule: "standard_taxable"
      })
    },
    positions: [
      {
        quantity: 1,
        price: 100,
        taxRate: 19,
        unity: refs.unity(1)
      }
    ],
    booking: {
      amount: 119,
      date: new Date(),
      checkAccount: refs.checkAccount(7)
    }
  });
  const factoryResult: CreatedInvoice = createdInvoice.data.created;
  const exactBooking: NonNullable<OperationData<"bookInvoice">> = createdInvoice.data.booking;
  void factoryResult;
  void exactBooking;
  const convertedInvoice = await client.invoices.createFromOrder({
    orderId: 9,
    delivery: { channel: "mark-sent" },
    enshrine: true
  });
  const converted: SevdeskInvoice = convertedInvoice.data.created;
  void converted;
  const nextNumber: string = (await client.contacts.nextCustomerNumber()).data;
  void nextNumber;
  const users = await client.users.list({ limit: 1 });
  const userId: string | undefined = users.data[0]?.id;
  void userId;
  const sequence = await client.sequences.next({
    objectType: "Invoice",
    type: "RE"
  });
  const formatted: string = sequence.data.formatted;
  void formatted;
  const template = await client.layout.findTemplate({ type: "Invoice", name: "Standard" });
  const templateId: string | undefined = template?.id;
  void templateId;
  const enshrined = await client.invoices.enshrine(42);
  void enshrined.response.status;
  const listedPositions = await client.invoices.listPositions(42, {
    limit: 50,
    countAll: true,
    embed: ["part", "unity"]
  });
  const positionTaxRate: string | undefined = listedPositions.data[0]?.taxRate;
  const positionPageTotal: number | undefined = listedPositions.pagination.total;
  void positionTaxRate;
  void positionPageTotal;
  expectRejectedCall(client.invoices.listPositions, 42, { embed: ["contact"] });
  await client.invoices.updatePosition(9, { price: 25 });
  await client.raw.invoicePos.updateInvoicePos({
    path: { invoicePosId: 9 },
    body: { price: 25 }
  });
  const accounts = await client.checkAccounts.list({ limit: 1 });
  const accountId: string | undefined = accounts.data[0]?.id;
  const accountPage: number | undefined = accounts.pagination.total;
  void accountId;
  void accountPage;
  const transactions = await client.transactions.list({
    embed: ["checkAccount"],
    status: "created"
  });
  const transactionId: string | undefined = transactions.data[0]?.id;
  void transactionId;
  expectRejectedCall(client.transactions.list, { embed: ["contact"] });
  await client.tags.delete(33, { confirm: true });
  expectRejectedCall(client.tags.delete, 33);
  const exported = await client.exports.invoices({
    filter: { invoiceTypes: ["normal"] }
  });
  const exportName: string | undefined = exported.data.filename;
  void exportName;
  const reported = await client.reports.invoices({ view: "csv" });
  const reportName: string | undefined = reported.data.filename;
  void reportName;
  const range = { startDate: "2026-12-01", endDate: new Date() };
  await client.reports.vouchers({ view: "all", filter: { ...range, startPayDate: 1796079600 } });
  await client.reports.orders({ filter: range });
  await client.exports.transactions({ filter: range });
  await client.exports.datevCsv({ ...range, scope: "EXTCD" });
  expectRejectedCall(client.exports.voucherZip, { filter: { startDate: true } });
  const config = await client.exports.getConfig(7);
  expectTypeOf(config.data).toEqualTypeOf<ExportConfig>();
  expectTypeOf(config.data.accountantNumber).toEqualTypeOf<string>();
  const hash = await client.exports.downloadHash("job-1");
  expectTypeOf(hash.data).toEqualTypeOf<{ progressHash: string }>();
  const download = await client.exports.jobDownloadInfo("job-1");
  expectTypeOf(download.data).toEqualTypeOf<ExportJobDownloadInfo>();
  const receipt = await client.vouchers.downloadDocument(12);
  expectTypeOf(receipt.data).toEqualTypeOf<FileEnvelope>();
  expectTypeOf((await client.documents.download("12")).data).toEqualTypeOf<FileEnvelope>();
  expectTypeOf(client.reports).not.toHaveProperty("creditNotes");
  expectTypeOf(client.exports).not.toHaveProperty("datevDeprecated");
  await client.invoices.update(42, {
    propertyIsEInvoice: true,
    customerInternalNote: "PO-4711",
    einvoiceReference: "purchase-order",
    propertyEInvoiceMail: "billing@example.com"
  });
  await client.invoices.update(42, {
    addressName: "Example GmbH",
    addressStreet: null,
    addressZip: "01067",
    addressCity: "Dresden",
    paymentMethod: refs.paymentMethod(3)
  });
  expectRejectedCall(client.invoices.update, 42, { addressZip: 1067 });
  expectRejectedCall(client.invoices.update, 42, { addresStreet: "Example Street 1" });
  const { addressCity } = (await client.invoices.get(42)).data;
  expectTypeOf(addressCity).toEqualTypeOf<string | null | undefined>();
  expectTypeOf((await client.parts.get(3)).data.stock).toEqualTypeOf<number>();
  await client.creditNotes.update(8, {
    header: "Updated",
    propertyIsEInvoice: true,
    propertyEInvoiceMail: null
  });
  await client.vouchers.update(5, { description: "Updated" });
  const templates = await client.textTemplates.list({ objectType: "RE" });
  const textTemplateId: string | undefined = templates.data[0]?.id;
  void textTemplateId;
}

expectTypeOf(createSevdeskClient).parameter(0).not.toHaveProperty("statusMappings");

void verifyCuratedAndRawContracts;
