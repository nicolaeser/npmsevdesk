import { createSevdeskClient, refs } from "npmsevdesk";

const apiToken = process.env.SEVDESK_API_TOKEN;
if (!apiToken) {
  throw new Error("Set SEVDESK_API_TOKEN before running this example.");
}

const client = createSevdeskClient({ apiToken });

try {
  // Replace the sample IDs with documents from your test tenant.
  const orderId = 5;
  const creditNoteId = 6;
  const voucherId = 8;
  const page = { limit: 50, countAll: true };
  const [lines, discounts, related, credits, vouchers] = await Promise.all([
    client.orders.listPositions(orderId, { ...page, embed: ["part", "unity"] }),
    client.orders.listDiscounts(orderId, page),
    client.orders.listRelatedObjects(orderId, { ...page, includeItself: false }),
    client.creditNotes.listPositions(creditNoteId, { ...page, embed: ["part"] }),
    client.vouchers.listPositions(voucherId, { ...page, embed: ["accountingType"] })
  ]);
  console.log(lines.pagination, discounts.pagination, related.pagination);
  console.log(credits.pagination, vouchers.pagination);

  // Filter by order first, then use a position ID to fetch a single line.
  const positions = await client.orderPositions.list({ order: refs.order(orderId), ...page });
  if (positions.data[0]) {
    const position = await client.orderPositions.get(Number(positions.data[0].id));
    console.log(position.response.status);
  }

  // Select a draft position explicitly before allowing a rename or deletion.
  const target = process.env.SEVDESK_DRAFT_ORDER_POSITION_ID;
  if (target && process.env.SEVDESK_ALLOW_DOCUMENT_WRITES === "true") {
    if (!/^\d+$/.test(target)) throw new Error("Expected a numeric position ID.");
    const positionId = Number(target);
    if (process.env.SEVDESK_ORDER_POSITION_ACTION === "rename") {
      await client.orderPositions.update(positionId, { name: "Consulting" });
    } else if (process.env.SEVDESK_ORDER_POSITION_ACTION === "delete") {
      await client.orderPositions.delete(positionId, { confirm: true });
    }
  }
} finally {
  client.dispose();
}
