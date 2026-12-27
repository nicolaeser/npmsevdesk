import { expectTypeOf } from "vitest";
import { expectRejectedCall } from "./type-assertions.js";
import {
  matchVoucherPositionGuidance,
  rawEmbed,
  readVoucherPositionAsset,
  refs,
  type CreatedVoucher,
  type CreditNotePositionListResult,
  type OrderPositionDeleteResult,
  type OrderPositionUpdateResult,
  type OrderRelatedObjectListResult,
  type SevdeskClient,
  type VoucherPosition10Input,
  type VoucherPosition20Input,
  type VoucherPositionListResult
} from "../src/index.js";
import type {
  AccountingTypeListResult,
  OrderDiscountListResult,
  OrderPositionListResult,
  OrderPositionsBundle
} from "../src/bundles-entry.js";
import type { VoucherPositionGuidanceMatch } from "../src/types-entry.js";

declare const client: SevdeskClient;

async function positionContracts(): Promise<void> {
  const invoice = await client.invoices.listPositions(42, { countAll: true });
  const raw = await client.raw.invoice.getInvoicePositionsById({ path: { invoiceId: 42 } });
  expectTypeOf(raw.json.total).toEqualTypeOf<number | null | undefined>();
  expectTypeOf(invoice.raw.data.total).toEqualTypeOf<number | null | undefined>();
  expectTypeOf(invoice.pagination.total).toEqualTypeOf<number | undefined>();
  const bundle: OrderPositionsBundle = client.bundles.orderPositions;
  const list: OrderPositionListResult = await client.orders.listPositions("5", {
    embed: ["order", "part", "unity"]
  });
  expectTypeOf(list.json.total).toEqualTypeOf<number | null | undefined>();
  expectTypeOf(list.raw.data.total).toEqualTypeOf<number | null | undefined>();
  expectTypeOf(list.pagination.total).toEqualTypeOf<number | undefined>();
  const filtered = await client.orderPositions.list({ countAll: true });
  expectTypeOf(filtered.json.total).toEqualTypeOf<number | undefined>();
  const discounts: OrderDiscountListResult = await client.orders.listDiscounts(5, { embed: ["object"] });
  const related: OrderRelatedObjectListResult = await client.orders.listRelatedObjects(5, {
    includeItself: false, sortByType: true
  });
  expectTypeOf(discounts.json.total).toEqualTypeOf<number | null | undefined>();
  expectTypeOf(discounts.pagination.total).toEqualTypeOf<number | undefined>();
  expectTypeOf(related.json.total).toEqualTypeOf<number | null | undefined>();
  expectTypeOf(related.pagination.total).toEqualTypeOf<number | undefined>();
  const credits: CreditNotePositionListResult = await client.creditNotes.listPositions(6, {
    embed: ["creditNote", rawEmbed("part.category")]
  });
  const vouchers: VoucherPositionListResult = await client.vouchers.listPositions(8, {
    embed: ["accountDatev", "accountingType", "voucher"]
  });
  const legacy: AccountingTypeListResult = await client.vouchers.listAccountingTypes({ limit: 50 });
  expectTypeOf(legacy.data[0]?.objectName).toEqualTypeOf<"AccountingType" | undefined>();
  expectTypeOf(legacy.pagination.returned).toEqualTypeOf<number>();
  expectTypeOf(readVoucherPositionAsset(vouchers.objects?.[0])).toEqualTypeOf<boolean | undefined>();
  expectTypeOf(vouchers.data[0]?.isAsset).toEqualTypeOf<boolean | undefined>();
  expectTypeOf<CreatedVoucher["positions"][number]["isAsset"]>().toEqualTypeOf<boolean | undefined>();
  expectTypeOf<VoucherPosition10Input["isAsset"]>().toEqualTypeOf<boolean | undefined>();
  expectTypeOf<VoucherPosition20Input["isAsset"]>().toEqualTypeOf<boolean | undefined>();
  const guidance = await client.taxes.listGuidance({ scope: "expense" });
  const match: VoucherPositionGuidanceMatch = matchVoucherPositionGuidance(vouchers.data[0]!, guidance.data);
  if (match.matched) {
    expectTypeOf(match.guidance.account.number).toEqualTypeOf<string>();
    expectTypeOf(match).not.toHaveProperty("reason");
  } else {
    expectTypeOf(match.reason).toEqualTypeOf<
      "NO_ACCOUNT_DATEV" | "INVALID_ACCOUNT_DATEV" | "ACCOUNT_NOT_FOUND" | "ACCOUNT_AMBIGUOUS"
    >();
    expectTypeOf(match).not.toHaveProperty("guidance");
  }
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
