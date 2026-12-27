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
  // Fail the scan if it needs more than 100 pages of positions.
  const pagination = { limit: 50, maxPages: 100 };
  if (profile.data.bookkeepingSystem === BookkeepingSystem.LEGACY) {
    // Legacy references belong to AccountingType, even when their IDs resemble DATEV IDs.
    const positions = await fetchAll(
      (page) => client.vouchers.listPositions(voucherId, { ...page, embed: ["accountingType"] }),
      pagination
    );
    // AccountingType may ignore offsets. Check only the accounts in this response.
    const types = await client.vouchers.listAccountingTypes();
    return positions.items.map(({ id, isAsset, accountingType }) => {
      // Accept only positive decimal IDs in embedded references.
      const value = accountingType?.id;
      const accountId =
        typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value) : value;
      const accounts =
        accountingType?.objectName === "AccountingType" &&
        typeof accountId === "number" &&
        Number.isSafeInteger(accountId) &&
        accountId > 0
          ? types.data.filter((type) => type.id === String(accountId))
          : [];
      return {
        id,
        isAsset,
        accounts,
        reviewReason: accounts.length === 1 ? undefined : "No unique match in this response"
      };
    });
  }

  // Load the tenant's expense guidance once for all position pages.
  const guidance = await client.taxes.listGuidance({ scope: "expense" });
  const positions = await fetchAll(
    (page) => client.vouchers.listPositions(voucherId, { ...page, embed: ["accountDatev"] }),
    pagination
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
