import { expectRejectedCall } from "./type-assertions.js";
import {
  type CreatedPartResult,
  PartStatus,
  type PartCreateInput,
  type PartCreatePayload,
  type PartListResult,
  type PartResult,
  type PartStockResult,
  type PartUpdateInput,
  type PartUpdatePayload,
  type UpdatedPartResult,
  createSevdeskClient,
  refs
} from "../src/index.js";

const client = createSevdeskClient({ apiToken: "token" });

const createInput = {
  name: "Widget",
  partNumber: "SKU-1",
  stock: 1,
  unity: refs.unity(1),
  taxRate: 19,
  status: PartStatus.ACTIVE
} satisfies PartCreateInput;

const updateInput = { status: "inactive" } satisfies PartUpdateInput;
const listed: Promise<PartListResult> = client.parts.list({ embed: ["category", "unity"] });
const found: Promise<PartResult> = client.parts.get(1);
const stock: Promise<PartStockResult> = client.parts.getStock(1);
const created: Promise<CreatedPartResult> = client.parts.create(createInput);
const updated: Promise<UpdatedPartResult> = client.parts.update(1, updateInput);

declare const createPayload: PartCreatePayload;
declare const updatePayload: PartUpdatePayload;
void [listed, found, stock, created, updated, createPayload, updatePayload];

expectRejectedCall(client.parts.create, { name: "Incomplete" });
expectRejectedCall(client.parts.update, 1, {});
expectRejectedCall(client.parts.update, 1, { status: 51 });
expectRejectedCall(client.parts.create, { ...createInput, unity: refs.category(1) });
expectRejectedCall(client.parts.list, { embed: ["contact"] });
expectRejectedCall(client.parts.get, "part-1");
