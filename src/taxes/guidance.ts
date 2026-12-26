import { normalizeSevdeskId } from "../types/references.js";
import { SevdeskConfigurationError, SevdeskResponseValidationError } from "../utils/errors.js";
import { GuidanceTaxRate } from "./constants.js";
import type {
  NormalizedGuidanceRate,
  NormalizedTaxGuidance,
  ReceiptGuideWire,
  VoucherPositionGuidanceMatch
} from "./types.js";

function guidanceId(value: unknown): number | undefined {
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  try {
    return normalizeSevdeskId(value, "ReceiptGuidance");
  } catch (error) {
    if (error instanceof SevdeskConfigurationError) return undefined;
    throw error;
  }
}

export function matchVoucherPositionGuidance(
  position: {
    readonly accountDatev?: { readonly id: number | string; readonly objectName: string } | null;
  },
  guidance: readonly NormalizedTaxGuidance[]
): VoucherPositionGuidanceMatch {
  const account = position?.accountDatev;
  if (account == null) return { matched: false, reason: "NO_ACCOUNT_DATEV" };
  const id = account.objectName === "AccountDatev" ? guidanceId(account.id) : undefined;
  if (id === undefined) return { matched: false, reason: "INVALID_ACCOUNT_DATEV" };
  return matchGuidanceAccount(guidance, (entry) => entry.account.id === id);
}

export function matchGuidanceAccount(
  guidance: readonly NormalizedTaxGuidance[],
  matches: (entry: NormalizedTaxGuidance) => boolean
) {
  let match: NormalizedTaxGuidance | undefined;
  for (const entry of guidance) {
    if (!matches(entry)) continue;
    if (match !== undefined) return { matched: false, reason: "ACCOUNT_AMBIGUOUS" } as const;
    match = entry;
  }
  if (match === undefined) return { matched: false, reason: "ACCOUNT_NOT_FOUND" } as const;
  return { matched: true, guidance: match } as const;
}

export function normalizeGuidance(value: ReceiptGuideWire): NormalizedTaxGuidance {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw malformedGuidance(value);
  }
  const accountId = guidanceId(value.accountDatevId);
  const accountNumber = value.accountNumber;
  const rules = value.allowedTaxRules;
  const receiptTypes = value.allowedReceiptTypes;
  if (
    accountId === undefined ||
    typeof accountNumber !== "string" ||
    accountNumber.trim().length === 0 ||
    !Array.isArray(rules) ||
    !Array.isArray(receiptTypes) ||
    !receiptTypes.every(
      (receiptType) => typeof receiptType === "string" && receiptType.trim().length > 0
    )
  ) {
    throw malformedGuidance(value);
  }
  return {
    account: {
      id: accountId,
      number: accountNumber.trim(),
      ...(typeof value.accountName === "string" ? { name: value.accountName } : {}),
      ...(typeof value.description === "string" ? { description: value.description } : {})
    },
    rules: normalizeGuidanceRules(rules, value),
    receiptTypes: receiptTypes.map((receiptType) => receiptType.trim())
  };
}

function normalizeGuidanceRules(
  rules: NonNullable<ReceiptGuideWire["allowedTaxRules"]>,
  guidance: ReceiptGuideWire
): readonly NormalizedTaxGuidance["rules"][number][] {
  const normalized = rules.map((rule) => {
    const id = guidanceId(rule?.id);
    if (
      rule === null ||
      typeof rule !== "object" ||
      Array.isArray(rule) ||
      id === undefined ||
      typeof rule.name !== "string" ||
      rule.name.trim().length === 0 ||
      !Array.isArray(rule.taxRates) ||
      !rule.taxRates.every((token) => typeof token === "string" && token.trim().length > 0)
    ) {
      throw malformedGuidance(guidance);
    }
    return {
      id,
      name: rule.name.trim(),
      ...(typeof rule.description === "string" ? { description: rule.description } : {}),
      rates: rule.taxRates.map((token) => normalizeGuidanceRate(token.trim()))
    };
  });
  if (new Set(normalized.map((rule) => rule.id)).size !== normalized.length) {
    throw malformedGuidance(guidance);
  }
  return normalized;
}

function malformedGuidance(value: unknown): SevdeskResponseValidationError {
  return new SevdeskResponseValidationError("sevdesk returned malformed ReceiptGuidance.", {
    value
  });
}

function normalizeGuidanceRate(token: string): NormalizedGuidanceRate {
  const percent =
    token === GuidanceTaxRate.ZERO
      ? 0
      : token === GuidanceTaxRate.SEVEN
        ? 7
        : token === GuidanceTaxRate.NINETEEN
          ? 19
          : undefined;
  return percent === undefined ? { token, known: false } : { token, percent, known: true };
}
