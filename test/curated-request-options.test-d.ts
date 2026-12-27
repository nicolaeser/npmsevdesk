import { expectTypeOf } from "vitest";
import type {
  ContactsBundle,
  ContactAccountingModule,
  ContactAddressesModule,
  ContactCommunicationWaysModule,
  ContactCustomFieldsModule,
  ContactFieldSettingsModule,
  CostCentresBundle,
  DocumentsBundle,
  OrderPositionsBundle,
  PrivateTransactionRulesBundle,
  ExportsBundle,
  CreditNotesBundle,
  CuratedRequestOptions,
  InvoicesBundle,
  OrdersBundle,
  PaymentsBundle,
  VouchersBundle
} from "../src/index.js";
import type { CuratedRequestOptions as BundlesCuratedRequestOptions } from "../src/bundles-entry.js";
import type { CuratedRequestOptions as FocusedCuratedRequestOptions } from "../src/types-entry.js";

type Equal<TLeft, TRight> =
  (<TValue>() => TValue extends TLeft ? 1 : 2) extends <TValue>() => TValue extends TRight ? 1 : 2
    ? true
    : false;
type Assert<TValue extends true> = TValue;
type LastArgumentType<TValues extends readonly unknown[]> =
  Required<TValues> extends readonly [...unknown[], infer TLast] ? Exclude<TLast, undefined> : never;
type MethodRequestOptionAudit<TBundle> = {
  [TKey in keyof TBundle]: TBundle[TKey] extends (...args: infer TArguments) => unknown
    ? Equal<LastArgumentType<TArguments>, CuratedRequestOptions>
    : true;
};
type AssertAllMethods<TAudit extends { [TKey in keyof TAudit]: true }> = TAudit;

type _RejectWrongOptions = Assert<
  Equal<MethodRequestOptionAudit<{ list(options?: { timeoutMs: string }): void }>["list"], false>
>;
type _RejectMissingOptions = Assert<
  Equal<MethodRequestOptionAudit<{ list(): void }>["list"], false>
>;
type _BundlesExport = Assert<Equal<BundlesCuratedRequestOptions, CuratedRequestOptions>>;
type _FocusedExport = Assert<Equal<FocusedCuratedRequestOptions, CuratedRequestOptions>>;
type _Contacts = AssertAllMethods<MethodRequestOptionAudit<ContactsBundle>>;
type _ContactAccountingModule = AssertAllMethods<MethodRequestOptionAudit<ContactAccountingModule>>;
type _ContactAddressesModule = AssertAllMethods<MethodRequestOptionAudit<ContactAddressesModule>>;
type _ContactCommunicationWaysModule = AssertAllMethods<MethodRequestOptionAudit<ContactCommunicationWaysModule>>;
type _ContactCustomFieldsModule = AssertAllMethods<MethodRequestOptionAudit<ContactCustomFieldsModule>>;
type _ContactFieldSettingsModule = AssertAllMethods<MethodRequestOptionAudit<ContactFieldSettingsModule>>;
type _CostCentresBundle = AssertAllMethods<MethodRequestOptionAudit<CostCentresBundle>>;
type _DocumentsBundle = AssertAllMethods<MethodRequestOptionAudit<DocumentsBundle>>;
type _OrderPositionsBundle = AssertAllMethods<MethodRequestOptionAudit<OrderPositionsBundle>>;
type _PrivateTransactionRulesBundle = AssertAllMethods<MethodRequestOptionAudit<PrivateTransactionRulesBundle>>;
type _ExportsBundle = AssertAllMethods<MethodRequestOptionAudit<ExportsBundle>>;
type _Invoices = AssertAllMethods<MethodRequestOptionAudit<InvoicesBundle>>;
type _Orders = AssertAllMethods<MethodRequestOptionAudit<OrdersBundle>>;
type _Vouchers = AssertAllMethods<MethodRequestOptionAudit<VouchersBundle>>;
type _CreditNotes = AssertAllMethods<MethodRequestOptionAudit<CreditNotesBundle>>;
type _Payments = AssertAllMethods<MethodRequestOptionAudit<PaymentsBundle>>;

const validOptions = {
  signal: new AbortController().signal,
  timeoutMs: 15_000,
  resourceVersion: "2.0",
  retry: { attempts: 1, unsafe: false },
  headers: { "X-Test": "value" },
  axios: { maxRedirects: 0 }
} satisfies CuratedRequestOptions;
void validOptions;

const invalidTimeout = { timeoutMs: "15000" } as const;
expectTypeOf(invalidTimeout).not.toExtend<CuratedRequestOptions>();

const invalidResourceVersion = { resourceVersion: "latest" } as const;
expectTypeOf(invalidResourceVersion).not.toExtend<CuratedRequestOptions>();
