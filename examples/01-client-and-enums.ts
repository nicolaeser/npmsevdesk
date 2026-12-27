import {
  ContactDepth,
  InvoiceFromOrderPartialType,
  InvoiceStatus,
  InvoiceType,
  RecurringInterval,
  TaxRule,
  VoucherRecurringInterval,
  createSevdeskClient,
  type ContactDepthInput,
  type InvoiceFromOrderPartialTypeInput,
  type InvoiceStatusInput,
  type VoucherCreateInput
} from "npmsevdesk";

// Read the token from the environment to keep it out of source control.
const apiToken = process.env.SEVDESK_API_TOKEN;

if (!apiToken) {
  throw new Error("Set SEVDESK_API_TOKEN before running this example.");
}

const client = createSevdeskClient({
  apiToken,
  timeoutMs: 15_000,
  retries: {
    attempts: 2,
    unsafeOperations: false
  }
});

// RE means a normal invoice here and a final invoice when converting an order.
const status: InvoiceStatusInput = InvoiceStatus.OPEN;
const contactDepth: ContactDepthInput = ContactDepth.ORGANISATIONS_ONLY;
const finalInvoiceFromOrder: InvoiceFromOrderPartialTypeInput = InvoiceFromOrderPartialType.FINAL;

// Choose the explicit voucher schema code when the wire format matters.
const voucherInterval: VoucherCreateInput["recurringInterval"] = VoucherRecurringInterval.MONTHLY;

console.log({
  status,
  contactDepth,
  finalInvoiceFromOrder,
  voucherInterval,
  invoiceInterval: RecurringInterval.MONTHLY,
  normalInvoiceType: InvoiceType.NORMAL,
  standardTaxRule: TaxRule.STANDARD_TAXABLE
});

client.dispose();
