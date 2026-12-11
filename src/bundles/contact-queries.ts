import { SevdeskResponseValidationError } from "../utils/errors.js";

export function contactCount(value: unknown, label: string): number {
  const count = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) {
    throw new SevdeskResponseValidationError(`sevdesk returned an invalid ${label} count.`, {
      value
    });
  }
  return count;
}
