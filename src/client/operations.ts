import type { operations } from "../types/openapi.js";
import type { ResponseJsonFor } from "../types/operation.js";
import { operationCatalog as generated } from "./operation-catalog.js";

export type { OperationId } from "./operation-catalog.js";

export const operationCatalog: typeof generated = {
  ...generated,
  updateStatus: { ...generated.updateStatus, deprecated: true },
  exportDatevCSV: { ...generated.exportDatevCSV, method: "POST", documentedMethod: "GET" },
  exportDatevXML: { ...generated.exportDatevXML, method: "POST", documentedMethod: "GET" },
  exportDatevDepricated: { ...generated.exportDatevDepricated, removed: true }
};

type ReadArrayContracts = {
  [K in keyof operations as K extends `get${string}` | `list${string}`
    ? ResponseJsonFor<operations[K]> extends { objects?: readonly unknown[] }
      ? K
      : never
    : never]: ResponseJsonFor<operations[K]> extends { objects: readonly unknown[] }
    ? "required"
    : "optional";
} & { getProgress: "progress" };

export type ReadArrayContract = ReadArrayContracts[keyof ReadArrayContracts];

export const readArrayContracts: Partial<Record<keyof operations, ReadArrayContract>> = {
  getCheckAccounts: "required",
  getCheckAccountById: "optional",
  getTransactions: "required",
  getCheckAccountTransactionById: "optional",
  listPrivateTransactionRules: "optional",
  getContacts: "required",
  getContactById: "optional",
  getContactAddresses: "required",
  getContactAddressById: "optional",
  getCommunicationWays: "required",
  getCommunicationWayKeys: "required",
  getCommunicationWayById: "optional",
  getAccountingContact: "required",
  getAccountingContactById: "optional",
  getPlaceholder: "optional",
  getContactFields: "required",
  getContactFieldsById: "optional",
  getContactFieldSettings: "required",
  getContactFieldSettingById: "optional",
  getCreditNotes: "required",
  getcreditNoteById: "optional",
  getcreditNotePositions: "required",
  getProgress: "progress",
  getParts: "required",
  getPaymentMethods: "required",
  getPartById: "optional",
  getInvoices: "required",
  getInvoiceById: "optional",
  getInvoicePositionsById: "required",
  getInvoicePos: "required",
  getOrders: "required",
  getOrderById: "optional",
  getOrderPositionsById: "required",
  getDiscounts: "required",
  getRelatedObjects: "required",
  getOrderPositions: "required",
  getOrderPositionById: "optional",
  getVouchers: "required",
  getVoucherById: "optional",
  getVoucherPositions: "optional",
  getTags: "required",
  getTagById: "optional",
  getTagRelations: "required",
  getDocuments: "required",
  getSevUsers: "required",
  getStaticCountries: "required",
  getSevUserById: "optional",
  getTextTemplate: "required"
} satisfies ReadArrayContracts;
