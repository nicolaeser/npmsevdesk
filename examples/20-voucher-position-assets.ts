import {
  BookkeepingSystem,
  fetchAll,
  matchVoucherPositionGuidance,
  readVoucherPositionAsset,
  type SevdeskClient,
  type SevdeskIdInput
} from "npmsevdesk";

// Use an expense voucher and guidance from the same tenant.
export async function inspectExpensePositions(client: SevdeskClient, voucherId: SevdeskIdInput) {
  const profile = await client.taxes.getProfile();
  if (profile.data.bookkeepingSystem === BookkeepingSystem.LEGACY) {
    // Legacy references belong to AccountingType, even when their IDs resemble DATEV IDs.
    const positions = await fetchAll((page) =>
      client.vouchers.listPositions(voucherId, { ...page, embed: ["accountingType"] })
    );
    const types = await fetchAll((page) => client.vouchers.listAccountingTypes(page));
    // Embedded IDs keep their wire form, so compare both sides as numbers.
    return positions.items.map(({ id, isAsset, accountingType }) => ({
      id,
      isAsset,
      accounts: types.items.filter(
        (type) =>
          accountingType?.objectName === "AccountingType" &&
          Number(type.id) === Number(accountingType.id)
      )
    }));
  }

  // Load the tenant's expense guidance once for all position pages.
  const guidance = await client.taxes.listGuidance({ scope: "expense" });
  const positions = await fetchAll((page) =>
    client.vouchers.listPositions(voucherId, { ...page, embed: ["accountDatev"] })
  );
  return positions.items.map((position) => {
    const match = matchVoucherPositionGuidance(position, guidance.data);
    return {
      id: position.id,
      isAsset: position.isAsset,
      account: match.matched ? match.guidance.account : undefined,
      reviewReason: match.matched ? undefined : match.reason
    };
  });
}

// Use the same three-way check on a raw VoucherPos or a Factory voucherPos row.
export function inspectRawPosition(row: unknown) {
  const flag = readVoucherPositionAsset(row);
  if (flag === undefined) return "unknown";
  return flag ? "flag set" : "flag clear";
}
