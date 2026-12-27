import type { FileEnvelope, SevdeskResult } from "../types/result.js";
import { toRangeTimestamp, type SevdeskDateInput } from "../utils/date.js";
import { SevdeskConfigurationError, SevdeskResponseValidationError } from "../utils/errors.js";
import { normalizeFileEnvelope } from "../utils/files.js";
import { mapResultData } from "../utils/result.js";
import type { ExportRangeFilter, VoucherExportInput } from "./exports.js";
import { wireReference } from "./internal.js";

export async function mapFileResult<TJson, TData, TBody>(
  pending: Promise<SevdeskResult<TJson, TData, TBody>>,
  missing = "sevdesk returned no file content."
): Promise<SevdeskResult<TJson, FileEnvelope, TBody>> {
  const result = await pending;
  const envelope = normalizeFileEnvelope(result.json);
  if (typeof envelope.content !== "string") {
    throw new SevdeskResponseValidationError(missing, { value: result.json });
  }
  return mapResultData(result, envelope);
}

export function dateRange(
  start: SevdeskDateInput | undefined,
  end: SevdeskDateInput | undefined,
  startLabel = "startDate",
  endLabel = "endDate"
): { readonly start?: number; readonly end?: number } {
  const range = {
    ...(start === undefined ? {} : { start: toRangeTimestamp(start, "start", startLabel) }),
    ...(end === undefined ? {} : { end: toRangeTimestamp(end, "end", endLabel) })
  };
  if (range.start !== undefined && range.end !== undefined && range.end < range.start) {
    throw new SevdeskConfigurationError(`${endLabel} must not precede ${startLabel}.`);
  }
  return range;
}

export function dateRangeFilter(filter: Pick<ExportRangeFilter, "startDate" | "endDate">) {
  const { start, end } = dateRange(filter.startDate, filter.endDate);
  return {
    ...(start === undefined ? {} : { startDate: start }),
    ...(end === undefined ? {} : { endDate: end })
  };
}

export function rangeFilter(filter: ExportRangeFilter) {
  return {
    ...dateRangeFilter(filter),
    ...(filter.contact === undefined ? {} : { contact: wireReference(filter.contact) }),
    ...(filter.startAmount === undefined ? {} : { startAmount: filter.startAmount }),
    ...(filter.endAmount === undefined ? {} : { endAmount: filter.endAmount })
  };
}

export function voucherFilter(filter: NonNullable<VoucherExportInput["filter"]>) {
  const paid = dateRange(filter.startPayDate, filter.endPayDate, "startPayDate", "endPayDate");
  return {
    ...rangeFilter(filter),
    ...(paid.start === undefined ? {} : { startPayDate: paid.start }),
    ...(paid.end === undefined ? {} : { endPayDate: paid.end })
  };
}
