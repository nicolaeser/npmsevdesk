import type { operations } from "../types/openapi.js";
import type { RequestBodyFor } from "../types/operation.js";

type Replace<TValue, TReplacement> = Omit<TValue, keyof TReplacement> & TReplacement;

type RawContactCreatePayload = RequestBodyFor<operations["createContact"]>;
type RawInvoiceFactoryPayload = RequestBodyFor<operations["createInvoiceByFactory"]>;
type RawOrderFactoryPayload = RequestBodyFor<operations["createOrder"]>;
type RawVoucherFactoryPayload = RequestBodyFor<operations["voucherFactorySaveVoucher"]>;
type RawCreditNoteFactoryPayload = RequestBodyFor<operations["createcreditNote"]>;

export type ContactCreatePayload = RawContactCreatePayload;

export type ContactFactoryPayload = ContactCreatePayload;

export type InvoiceFactoryPayload = Replace<
  RawInvoiceFactoryPayload,
  {
    invoice: Replace<
      RawInvoiceFactoryPayload["invoice"],
      {
        invoiceType: string;
        sendType?: string | null;
        accountIntervall?: string | null;
        taxRule?: { id: number; objectName: "TaxRule" };
        taxType?: string;
        deliveryAddressCountry?: { id: number; objectName: "StaticCountry" };
        einvoiceReference?: string;
        costCentre?: { id: number; objectName: "CostCentre" };
        propertyEInvoiceMail?: string | null;
      }
    >;
  }
>;

export type OrderFactoryPayload = Replace<
  RawOrderFactoryPayload,
  {
    order: Replace<
      RawOrderFactoryPayload["order"],
      {
        orderType: string;
        sendType?: string | null;
        taxRule?: { id: number; objectName: "TaxRule" };
        taxType?: string;
        deliveryAddressCountry?: { id: number; objectName: "StaticCountry" };
      }
    >;
  }
>;

export type VoucherFactoryPayload = Replace<
  RawVoucherFactoryPayload,
  {
    voucher: Replace<
      RawVoucherFactoryPayload["voucher"],
      {
        voucherType: string;
        creditDebit: string;
        recurringInterval?: string | null;
        taxRule?: { id: number; objectName: "TaxRule" };
        taxType?: string;
      }
    >;
  }
>;

type SourceInvoicePayload<TReference> = TReference extends { readonly objectName: "Invoice" }
  ? { id: number; objectName: "Invoice" }
  : number;

export type CreditNoteFactoryPayload<TSourceInvoice = number> = Replace<
  RawCreditNoteFactoryPayload,
  {
    creditNote: Replace<
      RawCreditNoteFactoryPayload["creditNote"],
      {
        bookingCategory?: string | null;
        sendType?: string | null;
        taxRule?: { id: number; objectName: "TaxRule" };
        taxType?: string;
        deliveryAddressCountry?: { id: number; objectName: "StaticCountry" };
        deliveryDate?: string | number | null;
        deliveryDateUntil?: string | number | null;
        refSrcInvoice?: TSourceInvoice;
        refSrcVoucher?: number;
        propertyIsEInvoice?: boolean | null;
        costCentre?: { id: number; objectName: "CostCentre" };
        propertyEInvoiceMail?: string | null;
      }
    >;
  }
>;

export type CreditNoteFactoryPayloadFor<TInput> = CreditNoteFactoryPayload<
  TInput extends { readonly creditNote: { readonly refSrcInvoice: infer TReference } }
    ? SourceInvoicePayload<TReference>
    : number
>;

export interface InvoiceBookingPayload<TType extends string = string> {
  readonly amount: number;
  readonly date: number;
  readonly type: TType;
  readonly checkAccount: {
    readonly id: number;
    readonly objectName: "CheckAccount";
  };
  readonly checkAccountTransaction?: {
    readonly id: number;
    readonly objectName: "CheckAccountTransaction";
  };
  readonly createFeed?: boolean;
}

export interface VoucherBookingPayload<TType extends string = string> extends Omit<
  InvoiceBookingPayload<TType>,
  "date"
> {
  readonly date: string;
}

export interface StandardEmailDeliveryPayload {
  readonly toEmail: string;
  readonly subject: string;
  readonly text: string;
  readonly copy?: boolean;
  readonly additionalAttachments?: string;
  readonly ccEmail?: string;
  readonly bccEmail?: string;
}

export interface InvoiceEmailDeliveryPayload extends StandardEmailDeliveryPayload {
  readonly sendXml?: boolean;
}

export interface MarkSentDeliveryPayload<TSendType extends string = string> {
  readonly sendType: TSendType;
  readonly sendDraft: boolean;
}

export type DeliveryPayload<TSendType extends string = string> =
  InvoiceEmailDeliveryPayload | StandardEmailDeliveryPayload | MarkSentDeliveryPayload<TSendType>;
