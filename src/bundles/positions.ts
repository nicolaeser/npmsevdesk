import type {
  SevdeskCreditNotePosition,
  SevdeskOrderPosition,
  SevdeskVoucherPosition
} from "../domain/models.js";
import { normalizeNamed } from "../domain/normalizers.js";
import type { PaginatedDomainResult } from "../domain/results.js";
import type { components } from "../types/openapi.js";
import { SevdeskResponseValidationError } from "../utils/errors.js";
import type { EmbedInput } from "./embed.js";
import type { PageOptions } from "./types.js";

export type OrderPositionEmbedInput = EmbedInput<"order" | "part" | "sevClient" | "unity">;
export type CreditNotePositionEmbedInput = EmbedInput<"creditNote" | "part" | "sevClient" | "unity">;
export type VoucherPositionEmbedInput = EmbedInput<
  "accountDatev" | "accountingType" | "estimatedAccountingType" | "sevClient" | "voucher"
>;
export type OrderPositionListOptions = PageOptions<OrderPositionEmbedInput>;
export type CreditNotePositionListOptions = PageOptions<CreditNotePositionEmbedInput>;
export type VoucherPositionListOptions = PageOptions<VoucherPositionEmbedInput>;
export type OrderDiscountListOptions = PageOptions<EmbedInput<"object">>;
export interface OrderRelatedObjectListOptions extends PageOptions<OrderPositionEmbedInput> {
  readonly includeItself?: boolean;
  readonly sortByType?: boolean;
}

type Identified<T extends { id?: string; objectName?: string }> = Readonly<
  T & Required<Pick<T, "id" | "objectName">>
>;

export type OrderPosition = Identified<SevdeskOrderPosition>;
export type OrderPositionListResult = PaginatedDomainResult<
  "getOrderPositionsById",
  readonly OrderPosition[]
>;
export type CreditNotePositionListResult = PaginatedDomainResult<
  "getcreditNotePositions",
  readonly Identified<SevdeskCreditNotePosition>[]
>;
export type VoucherPositionListResult = PaginatedDomainResult<
  "getVoucherPositions",
  readonly Identified<SevdeskVoucherPosition>[]
>;
export type OrderDiscountListResult = PaginatedDomainResult<
  "getDiscounts",
  readonly Identified<components["schemas"]["Model_Discount"]>[]
>;

export interface OrderRelatedObject {
  readonly id: string;
  readonly objectName: string;
  readonly [field: string]: unknown;
}
export type OrderRelatedObjectListResult = PaginatedDomainResult<
  "getRelatedObjects",
  readonly OrderRelatedObject[]
>;

export function normalizeRelatedObject(value: SevdeskOrderPosition): OrderRelatedObject {
  if (typeof value?.objectName !== "string" || !value.objectName.trim()) {
    throw new SevdeskResponseValidationError("Missing related order object type.", { value });
  }
  return normalizeNamed(value, value.objectName, "related order object");
}

export function requirePositionOwner(
  reference: { readonly id: string; readonly objectName: string } | undefined,
  name: "Order" | "Voucher" | "CreditNote" | "Invoice",
  expectedId?: number
): number {
  if (reference?.objectName !== name) {
    throw new SevdeskResponseValidationError(`Expected a parent ${name} reference.`, {
      value: reference
    });
  }
  const id = Number(normalizeNamed(reference, name, "position owner").id);
  if (expectedId !== undefined && id !== expectedId) {
    throw new SevdeskResponseValidationError(`Unexpected parent ${name} id.`, { value: reference });
  }
  return id;
}

export function normalizeOrderPosition(
  value: SevdeskOrderPosition,
  orderId?: number
): OrderPosition {
  const position = normalizeNamed(value, "OrderPos", "order position");
  if (position.order !== undefined) requirePositionOwner(position.order, "Order", orderId);
  return position;
}
