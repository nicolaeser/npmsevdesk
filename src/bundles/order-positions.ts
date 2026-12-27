import type { SevdeskClient } from "../client/sevdesk-client.js";
import type { SevdeskOrder } from "../domain/models.js";
import { requireCollection, requireSingle } from "../domain/normalizers.js";
import type { DomainResult, PaginatedDomainResult } from "../domain/results.js";
import type { components } from "../types/openapi.js";
import type { SevdeskIdInput, SevdeskReference } from "../types/references.js";
import { SevdeskConfigurationError } from "../utils/errors.js";
import { mapPaginatedResultData, mapResultData } from "../utils/result.js";
import { validateFiniteNumber, validateInteger, validateNumberRange } from "../utils/validation.js";
import {
  asRequest,
  assertKnownFields,
  numericId,
  pageQueryWithEmbed,
  requireMatchingResultId,
  wireReference,
  type KnownFields
} from "./internal.js";
import {
  normalizeOrderPosition,
  requirePositionOwner,
  type OrderPosition,
  type OrderPositionListOptions
} from "./positions.js";
import type {
  CuratedRequestOptions,
  RequireAtLeastOne,
  WorkflowActionReceipt,
  WorkflowResult
} from "./types.js";
import { workflowActionReceipt, workflowWriteOptions, type WorkflowContext } from "./workflow.js";

export interface OrderPositionSearchOptions extends OrderPositionListOptions {
  readonly order?: SevdeskReference<"Order">;
}
export type OrderPositionSearchResult = PaginatedDomainResult<
  "getOrderPositions",
  readonly OrderPosition[]
>;
export type OrderPositionResult = DomainResult<"getOrderPositionById", OrderPosition>;

type OrderPositionPatch = components["schemas"]["Model_OrderPosUpdate"];
type OrderPositionUpdateFields = Pick<
  OrderPositionPatch,
  | "name"
  | "text"
  | "quantity"
  | "price"
  | "priceTax"
  | "priceGross"
  | "taxRate"
  | "discount"
  | "positionNumber"
  | "optional"
> & {
  readonly unity?: SevdeskReference<"Unity">;
  readonly part?: SevdeskReference<"Part">;
};
export type OrderPositionUpdateInput = RequireAtLeastOne<OrderPositionUpdateFields>;

type ReadStep = "getOrderPositionById" | "getOrderById";
type WriteStep = "updateOrderPosition" | "deleteOrderPos";
interface OrderPositionState {
  readonly before: OrderPosition;
  readonly order: SevdeskOrder;
}
export interface OrderPositionUpdatePartial extends Partial<OrderPositionState> {
  readonly receipt?: WorkflowActionReceipt<"updateOrderPosition">;
}
export type OrderPositionDeletePartial = Partial<OrderPositionState>;

export type OrderPositionUpdateResult = WorkflowResult<
  "orderPositions.update",
  OrderPositionState & {
    readonly receipt: WorkflowActionReceipt<"updateOrderPosition">;
    readonly position: OrderPosition;
  },
  ReadStep | "updateOrderPosition"
>;
export type OrderPositionDeleteResult = WorkflowResult<
  "orderPositions.delete",
  OrderPositionState & { readonly receipt: WorkflowActionReceipt<"deleteOrderPos"> },
  ReadStep | "deleteOrderPos"
>;

export class OrderPositionsBundle {
  public constructor(private readonly client: SevdeskClient) {}

  public async list(
    options: OrderPositionSearchOptions = {},
    requestOptions?: CuratedRequestOptions
  ): Promise<OrderPositionSearchResult> {
    if (options.order !== undefined && options.order?.objectName !== "Order") {
      throw new SevdeskConfigurationError("Order position filters require an Order reference.");
    }
    const orderId = options.order === undefined ? undefined : numericId(options.order.id, "order");
    const result = await this.client.raw.orderPos.getOrderPositions(
      asRequest<"getOrderPositions">(
        {
          query: {
            ...pageQueryWithEmbed(options, "order positions"),
            ...(orderId === undefined ? {} : { "order[id]": orderId, "order[objectName]": "Order" })
          }
        },
        requestOptions
      )
    );
    return mapPaginatedResultData(
      result,
      requireCollection(result.data, "order position").map((row) =>
        normalizeOrderPosition(row, orderId)
      )
    );
  }

  public async get(
    positionId: SevdeskIdInput,
    requestOptions?: CuratedRequestOptions
  ): Promise<OrderPositionResult> {
    const orderPosId = numericId(positionId, "order position");
    const result = await this.client.raw.orderPos.getOrderPositionById(
      asRequest<"getOrderPositionById">({ path: { orderPosId } }, requestOptions)
    );
    const position = normalizeOrderPosition(requireSingle(result.data, "order position"));
    return requireMatchingResultId(mapResultData(result, position), orderPosId);
  }

  public async update(
    positionId: SevdeskIdInput,
    input: OrderPositionUpdateInput,
    requestOptions?: CuratedRequestOptions
  ): Promise<OrderPositionUpdateResult> {
    const orderPosId = numericId(positionId, "order position");
    const body = positionPatch(input);
    const context = this.client.createWorkflowContext<
      "orderPositions.update",
      ReadStep | "updateOrderPosition",
      OrderPositionUpdatePartial
    >("orderPositions.update");
    const state = await this.loadDraft(context, orderPosId, requestOptions);
    let receipt: WorkflowActionReceipt<"updateOrderPosition"> | undefined;
    try {
      const updated = await context.step("update order position", "updateOrderPosition", () =>
        this.client.raw.orderPos.updateOrderPosition(
          asRequest<"updateOrderPosition">(
            { path: { orderPosId }, body },
            workflowWriteOptions(requestOptions)
          )
        )
      );
      receipt = workflowActionReceipt("updateOrderPosition", updated);
      const reloaded = await context.step("reload order position", "getOrderPositionById", () =>
        this.get(orderPosId, requestOptions)
      );
      requirePositionOwner(reloaded.data.order, "Order", Number(state.order.id));
      return context.result({ ...state, receipt, position: reloaded.data });
    } catch (error) {
      throw context.error(error, { partial: receipt ? { ...state, receipt } : state });
    }
  }

  public async delete(
    positionId: SevdeskIdInput,
    options: { readonly confirm: true },
    requestOptions?: CuratedRequestOptions
  ): Promise<OrderPositionDeleteResult> {
    if (options?.confirm !== true) {
      throw new SevdeskConfigurationError("orderPositions.delete requires { confirm: true }.");
    }
    const orderPosId = numericId(positionId, "order position");
    const context = this.client.createWorkflowContext<
      "orderPositions.delete",
      ReadStep | "deleteOrderPos",
      OrderPositionDeletePartial
    >("orderPositions.delete");
    const state = await this.loadDraft(context, orderPosId, requestOptions);
    try {
      const deleted = await context.step("delete order position", "deleteOrderPos", () =>
        this.client.raw.orderPos.deleteOrderPos(
          asRequest<"deleteOrderPos">({ path: { orderPosId } }, workflowWriteOptions(requestOptions))
        )
      );
      return context.result({ ...state, receipt: workflowActionReceipt("deleteOrderPos", deleted) });
    } catch (error) {
      throw context.error(error, { partial: state });
    }
  }

  private async loadDraft(
    context: WorkflowContext<string, ReadStep | WriteStep>,
    id: number,
    requestOptions?: CuratedRequestOptions
  ): Promise<OrderPositionState> {
    let before: OrderPosition | undefined;
    let order: SevdeskOrder;
    try {
      const position = await context.step("load order position", "getOrderPositionById", () =>
        this.get(id, requestOptions)
      );
      before = position.data;
      const orderId = requirePositionOwner(before.order, "Order");
      const parent = await context.step("load owning order", "getOrderById", () =>
        this.client.orders.get(orderId, [], requestOptions)
      );
      order = parent.data;
    } catch (error) {
      throw context.error(error, { partial: before ? { before } : {} });
    }
    if (order.status !== "DRAFT") {
      throw new SevdeskConfigurationError("Only draft order positions can be updated or deleted.");
    }
    return { before, order };
  }
}

const orderPositionUpdateFields: KnownFields<OrderPositionUpdateFields> = {
  name: true,
  text: true,
  quantity: true,
  price: true,
  priceTax: true,
  priceGross: true,
  taxRate: true,
  discount: true,
  positionNumber: true,
  optional: true,
  unity: true,
  part: true
};

function positionPatch(input: OrderPositionUpdateInput): OrderPositionPatch {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new SevdeskConfigurationError("Order position update requires a patch object.");
  }
  assertKnownFields<OrderPositionUpdateFields>(
    input,
    orderPositionUpdateFields,
    "Order position update"
  );
  const body: OrderPositionPatch = {};
  for (const key of ["quantity", "price", "priceTax", "priceGross", "discount"] as const) {
    const value = input[key];
    if (value !== undefined) {
      body[key] = value === null ? null : validateFiniteNumber(value, `order position ${key}`);
    }
  }
  if (input.taxRate !== undefined) {
    body.taxRate = input.taxRate === null
      ? null
      : validateNumberRange(input.taxRate, "order position taxRate", { minimum: 0, maximum: 100 });
  }
  if (input.positionNumber !== undefined) {
    body.positionNumber = input.positionNumber === null
      ? null
      : validateInteger(input.positionNumber, "order position positionNumber");
  }
  for (const key of ["name", "text"] as const) {
    const value = input[key];
    if (value === undefined) continue;
    if (value !== null && typeof value !== "string") {
      throw new SevdeskConfigurationError(`Order position ${key} must be a string or null.`);
    }
    body[key] = value;
  }
  if (input.optional !== undefined) {
    if (input.optional !== null && typeof input.optional !== "boolean") {
      throw new SevdeskConfigurationError("Order position optional must be a boolean or null.");
    }
    body.optional = input.optional;
  }
  if (input.part !== undefined) {
    if (input.part?.objectName !== "Part") {
      throw new SevdeskConfigurationError("Order position part requires a Part reference.");
    }
    body.part = wireReference(input.part);
  }
  if (input.unity !== undefined) {
    if (input.unity?.objectName !== "Unity") {
      throw new SevdeskConfigurationError("Order position unity requires a Unity reference.");
    }
    body.unity = wireReference(input.unity);
  }
  if (!Object.keys(body).length) {
    throw new SevdeskConfigurationError("Order position update requires at least one editable field.");
  }
  return body;
}
