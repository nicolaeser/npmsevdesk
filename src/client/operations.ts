import { operationCatalog as generated } from "./operation-catalog.js";

export type { OperationId } from "./operation-catalog.js";

export const operationCatalog: typeof generated = {
  ...generated,
  updateStatus: { ...generated.updateStatus, deprecated: true }
};
