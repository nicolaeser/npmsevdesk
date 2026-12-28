import type { components } from "../types/openapi.js";
import {
  ContactCategory,
  EInvoiceReferenceType,
  enumName,
  InvoiceType,
  LegacyTaxType,
  OrderType,
  RecurringInterval,
  SendType,
  TaxRule,
  VoucherDirection,
  VoucherRecurringInterval,
  VoucherType,
  type EnumMap
} from "../enums/domain-enums.js";
import { SevdeskResponseValidationError } from "../utils/errors.js";
import { normalizeSevdeskId } from "../types/references.js";
import type { CreatedCreditNote, CreatedInvoice, CreatedOrder, CreatedVoucher } from "./results.js";
import type {
  SevdeskContact,
  SevdeskCostCentre,
  SevdeskCreditNote,
  SevdeskInvoice,
  SevdeskInvoicePosition,
  SevdeskOrder,
  SevdeskPart,
  SevdeskUser,
  SevdeskCheckAccount,
  SevdeskTransaction,
  SevdeskTag,
  SevdeskTagRelation,
  SevdeskTextTemplate,
  SevdeskVoucher,
  SevdeskVoucherPosition,
  SemanticCode,
  SendSemanticCode
} from "./models.js";
import {
  normalizeContactStatus,
  normalizeCreditNoteStatus,
  normalizeInvoiceStatus,
  normalizeOrderStatus,
  normalizePartStatus,
  normalizeVoucherStatus
} from "./status.js";

export function normalizeContact(
  value: Omit<components["schemas"]["Model_ContactResponse"], "status"> & {
    readonly status?: unknown;
  }
): SevdeskContact {
  const record = requireRecord(value, "contact");
  const {
    id,
    objectName: _objectName,
    status,
    exemptVat,
    defaultDiscountAmount,
    defaultDiscountPercentage,
    governmentAgency,
    ...contact
  } = record;
  requireObjectName(_objectName, "Contact", "contact");
  const category = semanticCode(
    optionalReferenceId(contact.category, "contact.category"),
    ContactCategory,
    "contact.category"
  );
  const taxType = semanticCode(contact.taxType, LegacyTaxType, "contact.taxType");
  return {
    ...contact,
    id: requiredId(id, "contact"),
    objectName: "Contact",
    ...normalizeContactStatus(status),
    ...(exemptVat === undefined
      ? {}
      : { exemptVat: normalizeBoolean(exemptVat, "contact.exemptVat") }),
    ...(defaultDiscountAmount == null
      ? {}
      : {
          defaultDiscountAmount: decimalAmount(defaultDiscountAmount, "contact.defaultDiscountAmount")
        }),
    ...(defaultDiscountPercentage === undefined
      ? {}
      : {
          defaultDiscountPercentage: normalizeBoolean(
            defaultDiscountPercentage,
            "contact.defaultDiscountPercentage"
          )
        }),
    ...(governmentAgency === undefined
      ? {}
      : { governmentAgency: normalizeBoolean(governmentAgency, "contact.governmentAgency") }),
    semantic: {
      ...(category === undefined ? {} : { category }),
      ...(taxType === undefined ? {} : { taxType })
    }
  };
}

export interface CostCentreWire {
  readonly id: string | number;
  readonly objectName?: string;
  readonly number?: string | number | null;
  readonly name?: string | null;
  readonly color?: string | null;
}

export function normalizeCostCentre(value: CostCentreWire): SevdeskCostCentre {
  const { number, ...centre } = normalizeNamed(value, "CostCentre", "cost centre");
  if (
    (number != null && typeof number !== "string" && !Number.isSafeInteger(number)) ||
    (centre.name != null && typeof centre.name !== "string") ||
    (centre.color != null && typeof centre.color !== "string")
  ) {
    throw new SevdeskResponseValidationError("sevdesk returned invalid cost centre fields.", { value });
  }
  return {
    ...centre,
    ...(number === undefined ? {} : { number: number === null ? null : String(number) })
  };
}

export function normalizeInvoice(
  value: Omit<
    components["schemas"]["Model_InvoiceResponse"],
    "status" | "invoiceDate" | "timeToPay" | "reminderDeadline" | "costCentre"
  > & {
    readonly costCentre?: CostCentreWire | null;
    readonly status?: unknown;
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
  }
): SevdeskInvoice {
  const record = requireRecord(value, "invoice");
  const { id, objectName: _objectName, status, costCentre, ...invoice } = record;
  requireObjectName(_objectName, "Invoice", "invoice");
  const invoiceType = semanticCode(invoice.invoiceType, InvoiceType, "invoice.invoiceType");
  const sendType = sendSemanticCode(invoice.sendType, "invoice.sendType");
  const taxType = semanticCode(invoice.taxType, LegacyTaxType, "invoice.taxType");
  const taxRule = semanticCode(
    optionalReferenceId(invoice.taxRule, "invoice.taxRule"),
    TaxRule,
    "invoice.taxRule"
  );
  const einvoiceReference = semanticCode(
    invoice.einvoiceReference,
    EInvoiceReferenceType,
    "invoice.einvoiceReference"
  );
  return {
    ...invoice,
    ...(costCentre == null ? {} : { costCentre: normalizeCostCentre(costCentre) }),
    id: requiredId(id, "invoice"),
    objectName: "Invoice",
    ...normalizeInvoiceStatus(status),
    semantic: {
      ...(invoiceType === undefined ? {} : { invoiceType }),
      ...(sendType === undefined ? {} : { sendType }),
      ...(taxType === undefined ? {} : { taxType }),
      ...(taxRule === undefined ? {} : { taxRule }),
      ...(einvoiceReference === undefined ? {} : { einvoiceReference })
    }
  };
}

export function normalizeOrder(
  value: Omit<components["schemas"]["Model_OrderResponse"], "status"> & {
    readonly status?: unknown;
  }
): SevdeskOrder {
  const record = requireRecord(value, "order");
  const { id, objectName: _objectName, status, ...order } = record;
  requireObjectName(_objectName, "Order", "order");
  const orderType = semanticCode(order.orderType, OrderType, "order.orderType");
  const sendType = sendSemanticCode(order.sendType, "order.sendType");
  const taxType = semanticCode(order.taxType, LegacyTaxType, "order.taxType");
  const taxRule = semanticCode(
    optionalReferenceId(order.taxRule, "order.taxRule"),
    TaxRule,
    "order.taxRule"
  );
  return {
    ...order,
    id: requiredId(id, "order"),
    objectName: "Order",
    ...normalizeOrderStatus(status),
    semantic: {
      ...(orderType === undefined ? {} : { orderType }),
      ...(sendType === undefined ? {} : { sendType }),
      ...(taxType === undefined ? {} : { taxType }),
      ...(taxRule === undefined ? {} : { taxRule })
    }
  };
}

export function normalizeVoucher(
  value: Omit<components["schemas"]["Model_VoucherResponse"], "status" | "costCentre"> & {
    readonly costCentre?: CostCentreWire | null;
    readonly status?: unknown;
  }
): SevdeskVoucher {
  const record = requireRecord(value, "voucher");
  const { id, objectName: _objectName, status, costCentre, ...voucher } = record;
  requireObjectName(_objectName, "Voucher", "voucher");
  const voucherType = semanticCode(voucher.voucherType, VoucherType, "voucher.voucherType");
  const direction = semanticCode(voucher.creditDebit, VoucherDirection, "voucher.creditDebit");
  const interval = semanticCode(
    voucher.recurringInterval,
    VoucherRecurringInterval,
    "voucher.recurringInterval"
  );
  const recurringInterval = interval?.known === false
    ? semanticCode(voucher.recurringInterval, RecurringInterval, "voucher.recurringInterval")
    : interval;
  const taxType = semanticCode(voucher.taxType, LegacyTaxType, "voucher.taxType");
  const taxRule = semanticCode(
    optionalReferenceId(voucher.taxRule, "voucher.taxRule"),
    TaxRule,
    "voucher.taxRule"
  );
  return {
    ...voucher,
    ...(costCentre == null ? {} : { costCentre: normalizeCostCentre(costCentre) }),
    id: requiredId(id, "voucher"),
    objectName: "Voucher",
    ...normalizeVoucherStatus(status),
    semantic: {
      ...(voucherType === undefined ? {} : { voucherType }),
      ...(direction === undefined ? {} : { direction }),
      ...(recurringInterval === undefined ? {} : { recurringInterval }),
      ...(taxType === undefined ? {} : { taxType }),
      ...(taxRule === undefined ? {} : { taxRule })
    }
  };
}

export function normalizePart(
  value: Omit<components["schemas"]["Model_Part"], "id" | "objectName" | "status"> & {
    readonly id?: unknown;
    readonly objectName?: unknown;
    readonly status?: unknown;
  }
): SevdeskPart {
  const record = requireRecord(value, "part");
  const { id, objectName: _objectName, status, stock, ...part } = record;
  requireObjectName(_objectName, "Part", "part");
  const normalizedStatus =
    status === undefined || status === null ? undefined : normalizePartStatus(status);
  return {
    ...part,
    stock: stock == null ? stock : decimalAmount(stock, "part.stock"),
    id: requiredId(id, "part"),
    objectName: "Part",
    ...(normalizedStatus === undefined ? {} : normalizedStatus)
  };
}

export function normalizeCreditNote(
  value: Omit<components["schemas"]["Model_creditNoteResponse"], "status"> & {
    readonly costCentre?: CostCentreWire | null;
    readonly status?: unknown;
    readonly propertyIsEInvoice?: boolean | null;
    readonly propertyEInvoiceMail?: string | null;
  }
): SevdeskCreditNote {
  const record = requireRecord(value, "credit note");
  const { id, objectName: _objectName, status, costCentre, ...creditNote } = record;
  requireObjectName(_objectName, "CreditNote", "credit note");
  const sendType = sendSemanticCode(creditNote.sendType, "creditNote.sendType");
  const taxType = semanticCode(creditNote.taxType, LegacyTaxType, "creditNote.taxType");
  const taxRule = semanticCode(
    optionalReferenceId(creditNote.taxRule, "creditNote.taxRule"),
    TaxRule,
    "creditNote.taxRule"
  );
  return {
    ...creditNote,
    ...(costCentre == null ? {} : { costCentre: normalizeCostCentre(costCentre) }),
    id: requiredId(id, "credit note"),
    objectName: "CreditNote",
    ...normalizeCreditNoteStatus(status),
    semantic: {
      ...(sendType === undefined ? {} : { sendType }),
      ...(taxType === undefined ? {} : { taxType }),
      ...(taxRule === undefined ? {} : { taxRule })
    }
  };
}

export function normalizeCreatedInvoice(
  value: components["schemas"]["saveInvoiceResponse"] | undefined
): CreatedInvoice {
  if (!value?.invoice) {
    throw new SevdeskResponseValidationError(
      "sevdesk returned no invoice after Factory creation.",
      { value }
    );
  }
  return {
    invoice: normalizeInvoice(value.invoice),
    positions: savedPositions(value.invoicePos),
    ...(value.filename === undefined ? {} : { filename: value.filename })
  };
}

export function normalizeCreatedOrder(
  value: components["schemas"]["saveOrderResponse"] | undefined
): CreatedOrder {
  if (!value?.order) {
    throw new SevdeskResponseValidationError("sevdesk returned no order after Factory creation.", {
      value
    });
  }
  return {
    order: normalizeOrder(value.order),
    positions: savedPositions(value.orderPos)
  };
}

export function normalizeCreatedVoucher(
  value: components["schemas"]["saveVoucherResponse"] | undefined
): CreatedVoucher {
  if (!value?.voucher) {
    throw new SevdeskResponseValidationError(
      "sevdesk returned no voucher after Factory creation.",
      { value }
    );
  }
  return {
    voucher: normalizeVoucher(value.voucher),
    positions: savedPositions(value.voucherPos).map(normalizeVoucherPosition),
    ...(value.filename === undefined ? {} : { filename: value.filename })
  };
}

export function readVoucherPositionAsset(position: unknown): boolean | undefined {
  if (
    position === null ||
    typeof position !== "object" ||
    Array.isArray(position) ||
    ("objectName" in position &&
      position.objectName !== undefined &&
      position.objectName !== "VoucherPos") ||
    !("isAsset" in position) ||
    !Object.hasOwn(position, "isAsset")
  ) {
    return undefined;
  }
  return parseBoolean(voucherFlag(position.isAsset));
}

function voucherFlag(value: unknown): unknown {
  return typeof value === "string" ? value.trim().toLowerCase() : value;
}

export function normalizeVoucherPosition(
  value: components["schemas"]["Model_VoucherPosResponse"]
): SevdeskVoucherPosition {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return value as SevdeskVoucherPosition;
  }
  const { isAsset: assetFlag, ...position } = value;
  const net = parseBoolean(voucherFlag(position.net));
  const isAsset = parseBoolean(voucherFlag(assetFlag));
  return {
    ...position,
    ...(net === undefined ? {} : { net }),
    ...(isAsset === undefined ? {} : { isAsset })
  };
}

export function normalizeCreatedCreditNote(
  value: components["schemas"]["saveCreditNoteResponse"] | undefined
): CreatedCreditNote {
  if (!value?.creditNote) {
    throw new SevdeskResponseValidationError(
      "sevdesk returned no credit note after Factory creation.",
      { value }
    );
  }
  return {
    creditNote: normalizeCreditNote(value.creditNote),
    positions: savedPositions(value.creditNotePos)
  };
}

export function normalizeInvoicePosition(
  value: components["schemas"]["Model_InvoicePosResponse"]
): SevdeskInvoicePosition {
  const record = requireRecord(value, "invoice position");
  if (record.objectName !== undefined) {
    requireObjectName(record.objectName, "InvoicePos", "invoice position");
  }
  if (record.id === undefined) {
    return {
      ...record,
      objectName: "InvoicePos"
    };
  }
  return {
    ...record,
    id: requiredId(record.id, "invoice position"),
    objectName: "InvoicePos"
  };
}

export function normalizeUser(
  value: components["schemas"]["Model_SevUserResponse"]
): SevdeskUser {
  const record = requireRecord(value, "sevUser");
  const { id, objectName: _objectName, ...user } = record;
  if (_objectName !== undefined) {
    requireObjectName(_objectName, "SevUser", "sevUser");
  }
  return {
    ...user,
    id: requiredId(id, "sevUser"),
    objectName: "SevUser"
  };
}

export function normalizeCheckAccount(value: unknown): SevdeskCheckAccount {
  return normalizeNamed(
    requireRecord(value, "check account") as components["schemas"]["Model_CheckAccountResponse"],
    "CheckAccount",
    "check account"
  );
}

export function normalizeTransaction(
  value: components["schemas"]["Model_CheckAccountTransactionResponse"]
): SevdeskTransaction {
  const { amount, ...transaction } = normalizeNamed(
    value,
    "CheckAccountTransaction",
    "check-account transaction"
  );
  return {
    ...transaction,
    ...(amount === undefined ? {} : { amount: decimalAmount(amount, "transaction.amount") })
  };
}

export function normalizeTag(value: components["schemas"]["Model_TagResponse"]): SevdeskTag {
  return normalizeNamed(value, "Tag", "tag");
}

export function normalizeTagRelation(
  value: components["schemas"]["Model_TagCreateResponse"]
): SevdeskTagRelation {
  return normalizeNamed(value, "TagRelation", "tag relation");
}

export function normalizeTextTemplate(
  value: components["schemas"]["Model_TextTemplateResponse"]
): SevdeskTextTemplate {
  const record = requireRecord(value, "text template");
  const { id, ...rest } = record;
  return {
    ...rest,
    id: requiredId(id, "text template"),
    objectName: "TextTemplate"
  };
}

export function normalizeNamed<
  TValue extends { readonly id?: unknown; readonly objectName?: string },
  TName extends string
>(
  value: TValue,
  objectName: TName,
  label: string
): Omit<TValue, "id" | "objectName"> & { readonly id: string; readonly objectName: TName } {
  const record = requireRecord(value, label);
  const { id, objectName: received, ...rest } = record;
  if (received !== undefined && received !== objectName) {
    requireObjectName(received, objectName, label);
  }
  return {
    ...rest,
    id: requiredId(id, label),
    objectName
  };
}

export function requireCollection<T>(
  value: readonly T[] | undefined,
  resource: string
): readonly T[] {
  if (!Array.isArray(value)) {
    throw new SevdeskResponseValidationError(
      `sevdesk returned no ${resource} collection where an array was expected.`,
      { value }
    );
  }
  return value;
}

export function requireSingle<T>(value: readonly T[] | undefined, resource: string): T {
  const collection = requireCollection(value, resource);
  if (collection.length !== 1 || collection[0] === undefined) {
    throw new SevdeskResponseValidationError(
      `sevdesk returned ${collection.length} ${resource} objects where exactly one was expected.`,
      { value }
    );
  }
  return collection[0];
}

export function requireObject<T extends object>(
  value: T | readonly T[] | null | undefined,
  resource: string
): T {
  return Array.isArray(value)
    ? requireSingle(value as readonly T[], resource)
    : requireValue(value as T | null | undefined, resource);
}

export function requireValue<T>(value: T | null | undefined, resource: string): T {
  if (value === undefined || value === null) {
    throw new SevdeskResponseValidationError(
      `sevdesk returned no ${resource} where one was expected.`,
      { value }
    );
  }
  return value;
}

function requiredId(value: unknown, resource: string): string {
  if (typeof value !== "string" && typeof value !== "number") {
    throw new SevdeskResponseValidationError(`sevdesk returned no valid ${resource} id.`, {
      value
    });
  }
  try {
    return String(normalizeSevdeskId(value, resource));
  } catch (error) {
    throw new SevdeskResponseValidationError(
      `sevdesk returned no valid ${resource} id.`,
      { value },
      error
    );
  }
}

function requireObjectName(
  value: unknown,
  expected: string,
  resource: string
): asserts value is string {
  if (value !== expected) {
    throw new SevdeskResponseValidationError(
      `sevdesk returned an invalid objectName for ${resource}; expected "${expected}".`,
      { value }
    );
  }
}

export function parseBoolean(value: unknown): boolean | undefined {
  if (value === true || value === 1 || value === "1" || value === "true") return true;
  if (value === false || value === 0 || value === "0" || value === "false") return false;
  return undefined;
}

function normalizeBoolean(value: unknown, field: string): boolean {
  const result = parseBoolean(value);
  if (result !== undefined) return result;
  throw new SevdeskResponseValidationError(`sevdesk returned an invalid boolean for ${field}.`, {
    value
  });
}

export function decimalAmount(value: unknown, field: string): number {
  if (typeof value === "number" && Math.abs(value) <= Number.MAX_SAFE_INTEGER) return value;
  if (typeof value === "string") {
    const text = value.trim();
    const amount = Number(text);
    if (/^[+-]?\d+(?:\.\d+)?$/.test(text) && Math.abs(amount) <= Number.MAX_SAFE_INTEGER) {
      const [whole = "", fraction = ""] = text.replace(/^[+-]/, "").split(".");
      const units = whole.replace(/^0+/, "") || "0";
      const decimals = fraction.replace(/0+$/, "");
      const normalized = decimals ? `${units}.${decimals}` : units;
      const [digits = "", exponent] = String(Math.abs(amount)).split("e-");
      const roundTrip = exponent === undefined
        ? digits
        : `0.${"0".repeat(Number(exponent) - 1)}${digits.replace(".", "")}`;
      if (normalized === roundTrip) return amount;
    }
  }
  throw new SevdeskResponseValidationError(`sevdesk returned an invalid amount for ${field}.`, {
    value
  });
}

export function semanticCode<TMap extends EnumMap>(
  value: unknown,
  values: TMap,
  field: string
): SemanticCode<TMap> | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" && typeof value !== "number") {
    throw new SevdeskResponseValidationError(`sevdesk returned an invalid code for ${field}.`, {
      value
    });
  }
  const numeric = typeof Object.values(values)[0] === "number";
  const code = numeric && typeof value === "string" && /^-?\d+$/.test(value.trim())
    ? Number(value)
    : numeric ? value : String(value);
  if (numeric && !Number.isSafeInteger(code)) {
    throw new SevdeskResponseValidationError(`sevdesk returned an invalid code for ${field}.`, {
      value
    });
  }
  const name = enumName(values, code);
  if (name !== undefined) {
    return {
      name,
      code: values[name],
      known: true
    } as SemanticCode<TMap>;
  }
  return {
    name: "UNKNOWN",
    code,
    known: false
  } as SemanticCode<TMap>;
}

function sendSemanticCode(value: unknown, field: string): SendSemanticCode | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "" || value === 0) {
    return { name: "NOT_SENT", code: null, known: true };
  }
  return semanticCode(value, SendType, field);
}

function requireRecord<TValue>(value: TValue, resource: string): TValue {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new SevdeskResponseValidationError(`sevdesk returned an invalid ${resource} object.`, {
      value
    });
  }
  return value;
}

function optionalReferenceId(value: unknown, field: string): unknown {
  if (value === undefined || value === null) return undefined;
  if (
    typeof value !== "object" ||
    Array.isArray(value) ||
    !("id" in value) ||
    value.id === undefined ||
    value.id === null
  ) {
    throw new SevdeskResponseValidationError(
      `sevdesk returned an invalid reference for ${field}.`,
      { value }
    );
  }
  return value.id;
}

function savedPositions<TValue>(value: readonly TValue[] | undefined): readonly TValue[] {
  return Array.isArray(value) ? value : [];
}
