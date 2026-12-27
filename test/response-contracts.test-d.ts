import { expectTypeOf } from "vitest";
import {
  normalizeCheckAccountStatus,
  normalizeTransactionStatus,
  rawEnumCode,
  resolveEnumValueStrict,
  VoucherRecurringInterval,
  type components,
  type InvoiceCreateInput,
  type InvoiceFactoryPayload,
  type OpenApiEnumValue,
  type OperationData,
  type SevdeskContact,
  type SevdeskTransaction,
  type SevdeskVoucher,
  type SevdeskVoucherPosition,
  type VoucherCreateInput,
  type VoucherFactoryPayload
} from "../src/index.js";
import type { VoucherRecurringIntervalValue } from "../src/enums-entry.js";

type Transaction = components["schemas"]["Model_CheckAccountTransactionResponse"];
type Contact = components["schemas"]["Model_ContactResponse"];
type Progress = components["schemas"]["Export_Progress_Data"];
type CreditNote = components["schemas"]["Model_creditNoteResponse"];
type VoucherInterval = VoucherCreateInput["recurringInterval"];
type VoucherRule = NonNullable<components["schemas"]["Factory_Voucher"]["taxRule"]>;
type InvoiceRule = NonNullable<components["schemas"]["Factory_Invoice"]["taxRule"]>;

expectTypeOf<VoucherRecurringIntervalValue>().toEqualTypeOf<
  OpenApiEnumValue<"#/components/schemas/Model_Voucher/properties/recurringInterval/enum">
>();
expectTypeOf<VoucherRecurringIntervalValue>().toExtend<VoucherInterval>();
expectTypeOf<"P6Y0M0W">().not.toExtend<VoucherInterval>();
expectTypeOf<"P0Y1M0W">().not.toExtend<InvoiceCreateInput["accountIntervall"]>();
const futureInterval = rawEnumCode("VoucherRecurringInterval", "P6Y0M0W");
expectTypeOf(futureInterval).toExtend<VoucherInterval>();
expectTypeOf(futureInterval).not.toExtend<InvoiceCreateInput["accountIntervall"]>();
expectTypeOf(resolveEnumValueStrict(VoucherRecurringInterval, futureInterval)).toEqualTypeOf<"P6Y0M0W">();
expectTypeOf(rawEnumCode("InvoiceType", "FUTURE")).not.toExtend<VoucherInterval>();
expectTypeOf(rawEnumCode("VoucherRecurringInterval", 42)).not.toExtend<VoucherInterval>();
declare const voucher: SevdeskVoucher;
const interval = voucher.semantic.recurringInterval;
if (interval?.name === "MONTHLY") {
  expectTypeOf(interval.code).toEqualTypeOf<"P0Y1M" | "P0Y1M0W">();
}

expectTypeOf<InvoiceRule["id"]>().toEqualTypeOf<number | "1" | "2" | "3" | "4" | "5" | "11" | "17" | "18" | "19" | "20" | "21">();
expectTypeOf<VoucherRule["id"]>().toEqualTypeOf<number | "1" | "2" | "3" | "4" | "5" | "11">();
expectTypeOf<NonNullable<InvoiceFactoryPayload["invoice"]["taxRule"]>["id"]>().toEqualTypeOf<number>();
expectTypeOf<NonNullable<VoucherFactoryPayload["voucher"]["taxRule"]>["id"]>().toEqualTypeOf<number>();

expectTypeOf<Transaction["amount"]>().toEqualTypeOf<string | number | undefined>();
expectTypeOf<Contact["defaultDiscountAmount"]>().toEqualTypeOf<string | number | null | undefined>();
expectTypeOf<OperationData<"getProgress">>().toEqualTypeOf<
  Progress[] | (Progress & { current: number; total: number }) | undefined
>();
expectTypeOf<OperationData<"generateDownloadHash">>().toEqualTypeOf<
  Progress[] | { progressHash: string } | undefined
>();
expectTypeOf<SevdeskTransaction["amount"]>().toEqualTypeOf<number | undefined>();
expectTypeOf<SevdeskContact["defaultDiscountAmount"]>().toEqualTypeOf<number | undefined>();
expectTypeOf<SevdeskVoucherPosition["net"]>().toBeUnknown();
expectTypeOf<SevdeskVoucherPosition["isAsset"]>().toEqualTypeOf<boolean | undefined>();
expectTypeOf<OperationData<"updatecreditNote">>().toEqualTypeOf<CreditNote | CreditNote[] | undefined>();

const account = normalizeCheckAccountStatus("100");
if (account.status === "ACTIVE") expectTypeOf(account.statusCode).toEqualTypeOf<100>();
const transaction = normalizeTransactionStatus("350");
if (transaction.status === "AUTO_BOOKED") expectTypeOf(transaction.statusCode).toEqualTypeOf<350>();
