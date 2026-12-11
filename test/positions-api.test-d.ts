import { expectRejectedCall } from "./type-assertions.js";
import {
  rawEmbed,
  refs,
  type CreditNotePositionListResult,
  type OrderPositionDeleteResult,
  type OrderPositionUpdateResult,
  type OrderRelatedObjectListResult,
  type SevdeskClient,
  type VoucherPositionListResult
} from "../src/index.js";
import type {
  OrderDiscountListResult,
  OrderPositionListResult,
  OrderPositionsBundle
} from "../src/bundles-entry.js";

declare const client: SevdeskClient;

async function positionContracts(): Promise<void> {
  const bundle: OrderPositionsBundle = client.bundles.orderPositions;
  const list: OrderPositionListResult = await client.orders.listPositions("5", {
    embed: ["order", "part", "unity"]
  });
  const discounts: OrderDiscountListResult = await client.orders.listDiscounts(5, { embed: ["object"] });
  const related: OrderRelatedObjectListResult = await client.orders.listRelatedObjects(5, {
    includeItself: false, sortByType: true
  });
  const credits: CreditNotePositionListResult = await client.creditNotes.listPositions(6, {
    embed: ["creditNote", rawEmbed("part.category")]
  });
  const vouchers: VoucherPositionListResult = await client.vouchers.listPositions(8, {
    embed: ["accountingType", "voucher"]
  });
  const positions = await bundle.list({ order: refs.order(5), offset: 0 });
  for (const result of [list, positions, discounts, related, credits, vouchers]) {
    const returned: number = result.pagination.returned;
    const id: string | undefined = result.data[0]?.id;
    void [returned, id];
  }
  const position = await bundle.get("7");
  const kind: "OrderPos" = position.data.objectName;
  const originalId: string | undefined = position.objects?.[0]?.id;
  const update: OrderPositionUpdateResult = await bundle.update(7, {
    part: refs.part(12), unity: refs.unity(2), quantity: 3
  });
  for (const step of update.steps) {
    if (step.operationId === "getOrderById") {
      const status = step.data?.[0]?.status;
      void status;
    } else if (step.operationId === "updateOrderPosition") {
      const id: string | undefined = step.raw.data.objects?.id;
      void id;
    }
  }
  const deletion: OrderPositionDeleteResult = await bundle.delete(7, { confirm: true });
  const operation: "deleteOrderPos" = deletion.data.receipt.operationId;
  void [kind, originalId, operation];

  expectRejectedCall(bundle.get, "pos");
  expectRejectedCall(bundle.list, { order: refs.voucher(5) });
  expectRejectedCall(client.vouchers.listPositions, 8, { embed: ["creditNote"] });
  expectRejectedCall(client.creditNotes.listPositions, 6, { embed: ["voucher"] });
  expectRejectedCall(bundle.update, 7, { order: refs.order(8) });
  expectRejectedCall(bundle.update, 7, {});
  expectRejectedCall(bundle.update, 7, { part: refs.unity(5) });
  expectRejectedCall(bundle.update, 7, { priceNet: 50 });
  expectRejectedCall(bundle.delete, 7);
}

void positionContracts;
