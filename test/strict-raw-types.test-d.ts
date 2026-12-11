import { expectTypeOf } from "vitest";
import { expectRejectedCall } from "./type-assertions.js";
import type { SevdeskClient } from "../src/client/sevdesk-client.js";
import type { components, operations } from "../src/types/openapi.js";
import type {
  RawBinaryUpload,
  RequestBodyFor,
  RequestFor,
  ResultFor,
  ResponseJsonFor,
  SuccessStatusFor
} from "../src/types/operation.js";
import { fetchAll } from "../src/utils/pagination.js";

type Equal<TLeft, TRight> =
  (<TValue>() => TValue extends TLeft ? 1 : 2) extends <TValue>() => TValue extends TRight ? 1 : 2
    ? true
    : false;
type Assert<TValue extends true> = TValue;

type _DeleteResponseIsUndefined = Assert<
  Equal<ResponseJsonFor<operations["deleteInvoiceById"]>, undefined>
>;
type _InvoiceListSuccessStatus = Assert<Equal<SuccessStatusFor<operations["getInvoices"]>, 200>>;

declare const client: SevdeskClient;

expectRejectedCall(client.raw.invoice.getInvoiceById, {});
type GetInvoice = operations["getInvoiceById"];
expectTypeOf(client.raw.invoice.getInvoiceById).toEqualTypeOf<
  (request: RequestFor<GetInvoice>) => Promise<ResultFor<GetInvoice>>
>();

expectRejectedCall(client.raw.invoice.createInvoiceByFactory);
expectRejectedCall(client.raw.contact.createContact);

client.raw.voucher.voucherUploadFile({
  body: { file: new Blob(["voucher"]) }
});
client.raw.voucher.voucherUploadFile({
  body: { file: new Uint8Array([1, 2, 3]) }
});
client.raw.voucher.voucherUploadFile({
  body: { file: new ArrayBuffer(4) }
});
client.raw.voucher.voucherUploadFile({ body: new FormData() });
expectRejectedCall(client.raw.voucher.voucherUploadFile, { body: { file: "/tmp/voucher.pdf" } });

client.raw.invoice.invoiceRender({ path: { invoiceId: 1 } });
client.raw.invoicePos.updateInvoicePos({
  path: { invoicePosId: 9 },
  body: { price: 25 }
});
expectRejectedCall(client.raw.invoicePos.updateInvoicePos, { body: { price: 25 } });
client.raw.checkAccount.createFileImportAccount({
  body: { name: "Import", importType: "CSV" }
});
expectRejectedCall(client.raw.checkAccount.createFileImportAccount, { body: { name: "Import" } });
expectRejectedCall(client.raw.textTemplate.addTextTemplate, { body: { name: "Greeting" } });
const incompleteTextTemplate = {
  name: "Greeting"
} as const;
expectTypeOf(incompleteTextTemplate).not.toExtend<
  RequestBodyFor<operations["updateTextTemplate"]>
>();

const binaryValues: readonly RawBinaryUpload[] = [new Blob(), new Uint8Array(), new ArrayBuffer(0)];
void binaryValues;

const invoiceFactoryBody = {
  invoice: {
    invoiceDate: "30.07.2026",
    contact: { id: 1, objectName: "Contact" },
    contactPerson: { id: 2, objectName: "SevUser" },
    status: "100",
    invoiceType: "RE",
    currency: "EUR",
    mapAll: true,
    taxRule: { id: 1, objectName: "TaxRule" }
  },
  invoicePosSave: [],
  invoicePosDelete: null,
  discountSave: null,
  discountDelete: null,
  takeDefaultAddress: true
} satisfies RequestBodyFor<operations["createInvoiceByFactory"]>;
void invoiceFactoryBody;

const smallBusinessInvoice = {
  invoiceDate: "30.07.2026",
  contact: { id: 1, objectName: "Contact" },
  contactPerson: { id: 2, objectName: "SevUser" },
  status: "100",
  invoiceType: "RE",
  currency: "EUR",
  mapAll: true,
  taxType: "ss"
} satisfies components["schemas"]["Factory_Invoice"];
void smallBusinessInvoice;

const voucherFactoryBody = {
  voucher: {
    objectName: "Voucher",
    mapAll: true,
    status: 50,
    voucherType: "VOU",
    creditDebit: "D",
    taxRule: { id: 9, objectName: "TaxRule" }
  },
  voucherPosSave: [
    {
      objectName: "VoucherPos",
      mapAll: true,
      taxRate: 19,
      net: true,
      sumNet: 100,
      sumGross: 119,
      accountDatev: { id: 1, objectName: "AccountDatev" }
    }
  ],
  voucherPosDelete: null
} satisfies RequestBodyFor<operations["voucherFactorySaveVoucher"]>;
void voucherFactoryBody;

async function assertPaginationInference(): Promise<void> {
  const result = await fetchAll(async () => ({
    data: [{ id: 1, label: "first" }] as const,
    json: { objects: [{ id: 1, label: "first" }] },
    raw: { status: 200 }
  }));
  type InferredItem = (typeof result.items)[number];
  const item: InferredItem = { id: 1, label: "first" };
  const exact: { readonly id: 1; readonly label: "first" } = item;
  void exact;
  expectTypeOf(item).not.toExtend<string>();
}
void assertPaginationInference;
