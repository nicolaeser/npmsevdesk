import type { components } from "../types/openapi.js";
import { normalizeSevdeskId } from "../types/references.js";
import type { SevdeskResult } from "../types/result.js";
import { SevdeskConfigurationError, SevdeskResponseValidationError } from "../utils/errors.js";
import { mapResultData } from "../utils/result.js";

type LetterJobWire = components["schemas"]["Model_LetterJobResponse"];
type LetterJobJson = { objects?: LetterJobWire[] | LetterJobWire | null };

export interface SevdeskLetterJob {
  readonly id: string | null;
  readonly objectName?: string;
  readonly statusMsg?: unknown;
  readonly jobCreated?: unknown;
  readonly jobReceived?: unknown;
  readonly jobProcessed?: unknown;
  readonly jobConfirmed?: unknown;
  readonly jobQueued?: unknown;
  readonly chargedPrice?: unknown;
  readonly [field: string]: unknown;
}

export interface PostDispatchConfirmation {
  readonly confirm: true;
}

export interface PostDispatchData {
  readonly letterJobs: readonly SevdeskLetterJob[];
}

export type LetterJobListResult = SevdeskResult<
  LetterJobJson,
  readonly SevdeskLetterJob[],
  undefined
>;

export type PostDispatchResult = SevdeskResult<
  LetterJobJson,
  PostDispatchData,
  Record<string, never>
>;

export function assertPostConfirmed(options: PostDispatchConfirmation, method: string): void {
  if (options?.confirm !== true) {
    throw new SevdeskConfigurationError(
      `${method} orders a paid letter that cannot be recalled; pass { confirm: true }.`
    );
  }
}

export function mapLetterJobListResult(
  result: SevdeskResult<LetterJobJson, unknown, undefined>
): LetterJobListResult {
  return mapResultData(
    result,
    letterJobRows(result.json, "sevdesk returned unreadable letter jobs.").map(normalizeLetterJob)
  );
}

export function mapPostDispatchResult(
  result: SevdeskResult<LetterJobJson, unknown, Record<string, never>>
): PostDispatchResult {
  const rows = letterJobRows(
    result.json,
    "sevdesk returned no readable confirmation for the postal dispatch. The letter may already be ordered, so check listLetterJobs before sending again."
  );
  return mapResultData(result, {
    letterJobs: rows.filter((row) => row.objectName === "LetterJob").map(normalizeLetterJob)
  });
}

function letterJobRows(json: unknown, message: string): readonly LetterJobWire[] {
  if (isRecord(json) && json.error == null) {
    const { objects } = json;
    const rows: readonly unknown[] = Array.isArray(objects)
      ? objects
      : objects === null
        ? []
        : [objects];
    if (rows.every(isRecord)) return rows as readonly LetterJobWire[];
  }
  throw new SevdeskResponseValidationError(message, { value: json });
}

function normalizeLetterJob(row: LetterJobWire): SevdeskLetterJob {
  return { ...row, id: letterJobId(row.id) };
}

function letterJobId(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  try {
    return String(normalizeSevdeskId(value, "letter job"));
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
