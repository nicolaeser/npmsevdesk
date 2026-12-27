import type { components } from "../types/openapi.js";
import type {
  EnumMap,
  EnumValue,
  EnumKey,
  ContactCategory,
  EInvoiceReferenceType,
  InvoiceType,
  LegacyTaxType,
  OrderType,
  RecurringInterval,
  SendType,
  TaxRule,
  VoucherDirection,
  VoucherRecurringInterval,
  VoucherType
} from "../enums/domain-enums.js";
import type {
  ContactNormalizedStatus,
  CreditNoteNormalizedStatus,
  InvoiceNormalizedStatus,
  OrderNormalizedStatus,
  PartNormalizedStatus,
  VoucherNormalizedStatus
} from "./status.js";

type WithIdentity<T, TObjectName extends string> = Omit<T, "id" | "objectName"> & {
  readonly id: string;
  readonly objectName: TObjectName;
};

type WithNormalizedStatus<
  T,
  TStatus extends { readonly status: string; readonly statusCode: number }
> = Omit<T, "status"> & TStatus;

export interface SevdeskCostCentre {
  readonly id: string;
  readonly objectName: "CostCentre";
  readonly number?: string | null;
  readonly name?: string | null;
  readonly color?: string | null;
}

type ContactWire = components["schemas"]["Model_ContactResponse"];
type InvoiceWire = components["schemas"]["Model_InvoiceResponse"];
type OrderWire = components["schemas"]["Model_OrderResponse"];
type VoucherWire = components["schemas"]["Model_VoucherResponse"];
type CreditNoteWire = components["schemas"]["Model_creditNoteResponse"];
type PartWire = components["schemas"]["Model_Part"];
type UserWire = components["schemas"]["Model_SevUserResponse"];
type CheckAccountWire = components["schemas"]["Model_CheckAccountResponse"];
type TransactionWire = components["schemas"]["Model_CheckAccountTransactionResponse"];
type TagWire = components["schemas"]["Model_TagResponse"];
type TagRelationWire = components["schemas"]["Model_TagCreateResponse"];
type TextTemplateWire = components["schemas"]["Model_TextTemplateResponse"];
type InvoiceBoundaryWire = Omit<
  WithIdentity<InvoiceWire, "Invoice">,
  "invoiceDate" | "timeToPay" | "reminderDeadline"
> & {
  readonly costCentre?: SevdeskCostCentre;
  readonly invoiceDate?: string | number | null;
  readonly timeToPay?: string | number | null;
  readonly reminderDeadline?: string | number | null;
  readonly einvoiceReference?: string | null;
  readonly propertyIsEInvoice?: boolean | null;
  readonly propertyEInvoiceMail?: string | null;
  readonly addressName?: string | null;
  readonly addressStreet?: string | null;
  readonly addressZip?: string | null;
  readonly addressCity?: string | null;
};

export type SemanticCode<TMap extends EnumMap> =
  | {
      [TName in EnumKey<TMap>]: {
        readonly name: TName;
        readonly code: TMap[TName];
        readonly known: true;
      };
    }[EnumKey<TMap>]
  | {
      readonly name: "UNKNOWN";
      readonly code:
        | (EnumValue<TMap> extends string ? string : never)
        | (EnumValue<TMap> extends number ? number : never);
      readonly known: false;
    };

export type SendSemanticCode =
  | SemanticCode<typeof SendType>
  | {
      readonly name: "NOT_SENT";
      readonly code: null;
      readonly known: true;
    };

export type SevdeskContact = Readonly<
  WithNormalizedStatus<
    Omit<
      WithIdentity<ContactWire, "Contact">,
      "exemptVat" | "defaultDiscountAmount" | "defaultDiscountPercentage" | "governmentAgency"
    > & {
      readonly exemptVat?: boolean;
      readonly defaultDiscountAmount?: number;
      readonly defaultDiscountPercentage?: boolean;
      readonly governmentAgency?: boolean;
    },
    ContactNormalizedStatus
  > & {
    readonly semantic: {
      readonly category?: SemanticCode<typeof ContactCategory>;
      readonly taxType?: SemanticCode<typeof LegacyTaxType>;
    };
  }
>;

export type SevdeskInvoice = Readonly<
  WithNormalizedStatus<InvoiceBoundaryWire, InvoiceNormalizedStatus> & {
    readonly semantic: {
      readonly invoiceType?: SemanticCode<typeof InvoiceType>;
      readonly sendType?: SendSemanticCode;
      readonly taxType?: SemanticCode<typeof LegacyTaxType>;
      readonly taxRule?: SemanticCode<typeof TaxRule>;
      readonly einvoiceReference?: SemanticCode<typeof EInvoiceReferenceType>;
    };
  }
>;

export type SevdeskOrder = Readonly<
  WithNormalizedStatus<WithIdentity<OrderWire, "Order">, OrderNormalizedStatus> & {
    readonly semantic: {
      readonly orderType?: SemanticCode<typeof OrderType>;
      readonly sendType?: SendSemanticCode;
      readonly taxType?: SemanticCode<typeof LegacyTaxType>;
      readonly taxRule?: SemanticCode<typeof TaxRule>;
    };
  }
>;

export type SevdeskVoucher = Readonly<
  WithNormalizedStatus<WithIdentity<VoucherWire, "Voucher">, VoucherNormalizedStatus> & {
    readonly costCentre?: SevdeskCostCentre;
    readonly semantic: {
      readonly voucherType?: SemanticCode<typeof VoucherType>;
      readonly direction?: SemanticCode<typeof VoucherDirection>;
      readonly recurringInterval?:
        | SemanticCode<typeof VoucherRecurringInterval>
        | SemanticCode<typeof RecurringInterval>;
      readonly taxType?: SemanticCode<typeof LegacyTaxType>;
      readonly taxRule?: SemanticCode<typeof TaxRule>;
    };
  }
>;

export type SevdeskCreditNote = Readonly<
  WithNormalizedStatus<
    WithIdentity<CreditNoteWire, "CreditNote"> & {
      readonly costCentre?: SevdeskCostCentre;
      readonly propertyIsEInvoice?: boolean | null;
      readonly propertyEInvoiceMail?: string | null;
    },
    CreditNoteNormalizedStatus
  > & {
    readonly semantic: {
      readonly sendType?: SendSemanticCode;
      readonly taxType?: SemanticCode<typeof LegacyTaxType>;
      readonly taxRule?: SemanticCode<typeof TaxRule>;
    };
  }
>;

type MissingPartStatus = {
  readonly status?: undefined;
  readonly statusCode?: undefined;
  readonly statusKnown?: undefined;
};

export type SevdeskPart = Readonly<
  Omit<WithIdentity<PartWire, "Part">, "status"> & (PartNormalizedStatus | MissingPartStatus)
>;

export type SevdeskUser = Readonly<WithIdentity<UserWire, "SevUser">>;
export type SevdeskCheckAccount = Readonly<WithIdentity<CheckAccountWire, "CheckAccount">>;
export type SevdeskTransaction = Readonly<
  Omit<WithIdentity<TransactionWire, "CheckAccountTransaction">, "amount"> & {
    readonly amount?: number;
  }
>;
export type SevdeskTag = Readonly<WithIdentity<TagWire, "Tag">>;
export type SevdeskTagRelation = Readonly<WithIdentity<TagRelationWire, "TagRelation">>;
export type SevdeskTextTemplate = Readonly<
  Omit<TextTemplateWire, "id" | "objectName"> & {
    readonly id: string;
    readonly objectName: "TextTemplate";
  }
>;

export type SevdeskInvoicePosition = components["schemas"]["Model_InvoicePosResponse"];
export type SevdeskOrderPosition = components["schemas"]["Model_OrderPosResponse"];
export type SevdeskVoucherPosition = Omit<
  components["schemas"]["Model_VoucherPosResponse"],
  "isAsset"
> & {
  readonly isAsset?: boolean;
};
export type SevdeskCreditNotePosition = components["schemas"]["Model_creditNotePosResponse"];
export type SevdeskDiscount = components["schemas"]["Model_discountsResponse"];
