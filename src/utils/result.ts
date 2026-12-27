import type { AxiosHeaders, AxiosResponse } from "axios";
import { readArrayContracts, type OperationId, type ReadArrayContract } from "../client/operations.js";
import type { PaginatedSevdeskResult } from "../types/pagination-result.js";
import type { PaginationMetadata, PrimaryData, SevdeskResult } from "../types/result.js";
import { SevdeskResponseValidationError } from "./errors.js";
import { safeAxiosResponse } from "./axios-security.js";

const nullableTotalOperations: ReadonlySet<OperationId | undefined> = new Set<OperationId>([
  "getInvoicePositionsById",
  "getOrderPositionsById",
  "getDiscounts",
  "getRelatedObjects"
]);

export function createResult<TJson, TRequestBody = unknown>(
  raw: AxiosResponse<TJson, TRequestBody>,
  query?: Readonly<Record<string, unknown>>,
  operationId?: OperationId
): SevdeskResult<TJson, PrimaryData<TJson>, TRequestBody> {
  const safeRaw = safeAxiosResponse(raw);
  const json = safeRaw.data;
  const arrayContract = operationId === undefined ? undefined : readArrayContracts[operationId];
  const objects = extractObjects(json, arrayContract);
  const pagination = extractPagination(json, objects, query, operationId);
  const requestId = headerValue(safeRaw.headers, "x-request-id");
  return {
    data: objects,
    objects,
    json,
    raw: safeRaw,
    response: {
      status: safeRaw.status,
      statusText: safeRaw.statusText,
      headers: normalizeHeaders(safeRaw.headers),
      ...(requestId ? { requestId } : {})
    },
    ...(pagination ? { pagination } : {}),
    toJSON: () => json
  };
}

export function mapResultData<TJson, TCurrentData, TNextData, TRequestBody = unknown>(
  result: SevdeskResult<TJson, TCurrentData, TRequestBody>,
  data: TNextData
): SevdeskResult<TJson, TNextData, TRequestBody> {
  return {
    ...result,
    data
  };
}

export function mapPaginatedResultData<TJson, TCurrentData, TNextData, TRequestBody = unknown>(
  result: SevdeskResult<TJson, TCurrentData, TRequestBody>,
  data: TNextData
): PaginatedSevdeskResult<TJson, TNextData, TRequestBody> {
  if (result.pagination === undefined) {
    throw new SevdeskResponseValidationError(
      "sevdesk returned a collection result without pagination metadata.",
      { value: result.json }
    );
  }
  return {
    ...result,
    data,
    pagination: result.pagination
  };
}

export function extractObjects<TJson>(
  json: TJson,
  arrayContract?: ReadArrayContract
): PrimaryData<TJson> {
  const wrapped = isRecord(json) && "objects" in json;
  const objects = wrapped ? json.objects : json;
  if (arrayContract && !Array.isArray(objects)) {
    if (arrayContract !== "required" && !wrapped && isRecord(json)) {
      return undefined as PrimaryData<TJson>;
    }
    if (arrayContract === "progress") {
      if (
        isRecord(objects) &&
        Number.isSafeInteger(objects.current) &&
        Number.isSafeInteger(objects.total)
      ) {
        return objects as PrimaryData<TJson>;
      }
      throw new SevdeskResponseValidationError("sevdesk returned invalid export progress.", {
        value: json
      });
    }
    throw new SevdeskResponseValidationError("sevdesk returned an invalid objects array.", {
      value: json
    });
  }
  return objects as PrimaryData<TJson>;
}

function extractPagination(
  json: unknown,
  objects: unknown,
  query?: Readonly<Record<string, unknown>>,
  operationId?: OperationId
): PaginationMetadata | undefined {
  if (!Array.isArray(objects)) return undefined;
  const limit = finiteNumber(query?.limit);
  const offset = finiteNumber(query?.offset) ?? 0;
  const total = isRecord(json) ? paginationTotal(json.total, operationId) : undefined;
  const returned = objects.length;
  const next = offset + returned;
  const hasMore =
    total !== undefined
      ? next < total
      : returned === 0
        ? false
        : limit !== undefined && returned >= limit
          ? true
          : undefined;
  const nextOffset = hasMore && returned > 0 && Number.isSafeInteger(next) ? next : undefined;
  return {
    ...(limit === undefined ? {} : { limit }),
    offset,
    ...(total === undefined ? {} : { total }),
    returned,
    ...(nextOffset === undefined ? {} : { nextOffset }),
    ...(hasMore === undefined ? {} : { hasMore })
  };
}

function normalizeHeaders(headers: AxiosResponse["headers"]): Readonly<Record<string, string>> {
  const json =
    typeof (headers as AxiosHeaders).toJSON === "function"
      ? (headers as AxiosHeaders).toJSON()
      : headers;
  const entries = Object.entries(json).flatMap(([key, value]) =>
    value === undefined || value === null ? [] : [[key, String(value)] as const]
  );
  return Object.fromEntries(entries);
}

function headerValue(headers: AxiosResponse["headers"], name: string): string | undefined {
  const value =
    typeof (headers as AxiosHeaders).get === "function"
      ? (headers as AxiosHeaders).get(name)
      : headers[name];
  return value === undefined || value === null ? undefined : String(value);
}

function paginationTotal(value: unknown, operationId?: OperationId): number | undefined {
  if (value === undefined || (value === null && nullableTotalOperations.has(operationId))) {
    return undefined;
  }
  const total = typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value) : value;
  if (typeof total !== "number" || !Number.isSafeInteger(total) || total < 0) {
    throw new SevdeskResponseValidationError("sevdesk returned an invalid pagination total.", {
      value
    });
  }
  return total;
}

function finiteNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
