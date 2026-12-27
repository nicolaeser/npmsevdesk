import type {
  EnumInput,
  EnumMap,
  RawEnumCodeFor,
  ResolvedEnumValue
} from "../enums/domain-enums.js";
import { resolveEnumValueStrict } from "../enums/domain-enums.js";
import type { RequestOptions } from "../types/config.js";
import type { operations } from "../types/openapi.js";
import type { ExtraQuery, QueryValue, RequestFor } from "../types/operation.js";
import {
  normalizeSevdeskId,
  type EntityId,
  type SevdeskId,
  type SevdeskObjectName,
  type SevdeskReference
} from "../types/references.js";
import { SevdeskConfigurationError, SevdeskResponseValidationError } from "../utils/errors.js";
import {
  validatePaginationLimit,
  validatePaginationOffset,
  validateUnixTimestamp
} from "../utils/validation.js";
import type {
  DateFilter,
  InvoiceAddressInput,
  OperationRequest,
  PageOptions
} from "./types.js";

export function asRequest<TOperationId extends keyof operations>(
  value: OperationRequest<TOperationId>,
  requestOptions?: RequestOptions
): OperationRequest<TOperationId> {
  return requestOptions === undefined ? value : { ...value, options: requestOptions };
}

declare const forwardCompatibleBodyBrand: unique symbol;

export type ForwardCompatibleBody<TBody> = TBody & {
  readonly [forwardCompatibleBodyBrand]: true;
};

export function forwardCompatibleBody<TBody>(body: TBody): ForwardCompatibleBody<TBody> {
  return body as ForwardCompatibleBody<TBody>;
}

export function forwardCompatibleRequest<TOperationId extends keyof operations, TBody = unknown>(
  value: Omit<OperationRequest<TOperationId>, "body"> & {
    readonly body: ForwardCompatibleBody<TBody>;
  },
  requestOptions?: RequestOptions
): OperationRequest<TOperationId> {
  return (requestOptions === undefined
    ? value
    : { ...value, options: requestOptions }) as unknown as OperationRequest<TOperationId>;
}

export function assertOnlyKeys(
  value: unknown,
  allowedKeys: readonly string[],
  label: string
): asserts value is Readonly<Record<string, unknown>> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new SevdeskConfigurationError(`${label} must be an object.`);
  }
  const allowed = new Set(allowedKeys);
  const forbidden = Object.keys(value).filter((key) => !allowed.has(key));
  if (forbidden.length > 0) {
    throw new SevdeskConfigurationError(
      `${label} contains unsupported field${forbidden.length === 1 ? "" : "s"}: ${forbidden.join(
        ", "
      )}.`
    );
  }
}

export type KnownFields<TFields> = { readonly [TKey in keyof Required<TFields>]: true };

export function assertKnownFields<TFields extends object>(
  value: object,
  known: KnownFields<TFields>,
  label: string
): void {
  const present =
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined))
      : value;
  assertOnlyKeys(present, Object.keys(known), label);
}

export function invoiceAddressFields(input: InvoiceAddressInput): InvoiceAddressInput {
  const fields: Record<string, string | null> = {};
  for (const key of ["addressName", "addressStreet", "addressZip", "addressCity"] as const) {
    const value = input[key];
    if (value === undefined) continue;
    if (value !== null && typeof value !== "string") {
      throw new SevdeskConfigurationError(`Invoice ${key} must be a string or null.`);
    }
    fields[key] = value;
  }
  return fields;
}

export function numericId(id: EntityId, label = "entity"): number {
  return normalizeSevdeskId(id, label);
}

export function requireMatchingResultId<
  T extends { readonly data: { readonly id: string; readonly objectName: string } }
>(result: T, expectedId: number): T {
  if (result.data.id !== String(expectedId)) {
    throw new SevdeskResponseValidationError(
      `sevdesk returned a different ${result.data.objectName} than requested.`,
      { value: result.data }
    );
  }
  return result;
}

export function wireReference<TName extends SevdeskObjectName>(
  reference: SevdeskReference<TName>,
  label = reference.objectName
): { id: number; objectName: TName } {
  return {
    id: numericId(reference.id, label),
    objectName: reference.objectName
  };
}

export function costCentreFields(costCentre?: SevdeskReference<"CostCentre">) {
  if (costCentre === undefined) return {};
  if (costCentre?.objectName !== "CostCentre") {
    throw new SevdeskConfigurationError("Expected a CostCentre reference.");
  }
  return { costCentre: wireReference(costCentre) };
}

export function wireStringReference<TName extends SevdeskObjectName>(
  reference: SevdeskReference<TName>,
  expected?: TName
): { id: string; objectName: TName } {
  if (expected !== undefined && reference?.objectName !== expected) {
    throw new SevdeskConfigurationError(`Expected a ${expected} reference.`);
  }
  return {
    id: String(numericId(reference.id, reference.objectName)),
    objectName: reference.objectName
  };
}

export function requireEntityId(value: unknown, label: string): SevdeskId {
  const candidate = Array.isArray(value) ? value[0] : value;
  if (candidate !== null && typeof candidate === "object") {
    if ("id" in candidate && isEntityId(candidate.id)) {
      return responseEntityId(candidate.id, label);
    }
    for (const nestedKey of ["invoice", "order", "voucher", "creditNote"]) {
      const nested = (candidate as Record<string, unknown>)[nestedKey];
      if (
        nested !== null &&
        typeof nested === "object" &&
        "id" in nested &&
        isEntityId(nested.id)
      ) {
        return responseEntityId(nested.id, label);
      }
    }
  }
  throw new SevdeskResponseValidationError(
    `sevdesk did not return a valid id for ${label}; inspect the workflow raw JSON.`,
    { value }
  );
}

const serverManagedCreateFields = new Set(["id", "create", "update", "sevClient", "createUser"]);

export function omitServerManagedCreateFields<T extends Readonly<Record<string, unknown>>>(
  value: T,
  additionalFields: readonly string[] = []
): Omit<T, "id" | "create" | "update" | "sevClient" | "createUser"> {
  const excluded = new Set([...serverManagedCreateFields, ...additionalFields]);
  return Object.fromEntries(Object.entries(value).filter(([key]) => !excluded.has(key))) as Omit<
    T,
    "id" | "create" | "update" | "sevClient" | "createUser"
  >;
}

export function enumCode<
  TMap extends EnumMap,
  TInput extends EnumInput<TMap> | RawEnumCodeFor<TMap>
>(map: TMap, input: TInput, label: string): ResolvedEnumValue<TMap, TInput> {
  const value = resolveEnumValueStrict(map, input as never) as ResolvedEnumValue<TMap, TInput>;
  if (typeof value !== "string" && typeof value !== "number") {
    throw new SevdeskConfigurationError(`Invalid ${label}.`);
  }
  return value;
}

export function numericEnumCode<
  TMap extends Readonly<Record<string, number>>,
  TInput extends EnumInput<TMap> | RawEnumCodeFor<TMap>
>(map: TMap, input: TInput, label: string): ResolvedEnumValue<TMap, TInput> {
  const value = enumCode(map, input, label);
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isSafeInteger(number)) {
    throw new SevdeskConfigurationError(`Unknown ${label} "${String(input)}".`);
  }
  return number as ResolvedEnumValue<TMap, TInput>;
}

export function stringEnumCode<
  TMap extends Readonly<Record<string, string>>,
  TInput extends EnumInput<TMap> | RawEnumCodeFor<TMap>
>(map: TMap, input: TInput, label: string): ResolvedEnumValue<TMap, TInput> {
  return enumCode(map, input, label);
}

export function dateFilter(value: DateFilter | undefined): number | undefined {
  if (value === undefined) return undefined;
  return validateUnixTimestamp(value, "date filter");
}

export function pageQuery(
  options: Pick<PageOptions, "limit" | "offset" | "countAll">,
  label: string
): { limit?: number; offset?: number; countAll?: boolean } {
  return {
    ...(options.limit === undefined ? {} : { limit: validatePaginationLimit(options.limit, label) }),
    ...(options.offset === undefined
      ? {}
      : { offset: validatePaginationOffset(options.offset, label) }),
    ...(options.countAll === undefined ? {} : { countAll: options.countAll })
  };
}

export function pageQueryWithEmbed<T extends string>(options: PageOptions<T>, label: string) {
  return {
    ...pageQuery(options, label),
    ...(options.embed?.length ? { embed: [...options.embed] } : {})
  };
}

export function compactQuery(
  entries: Readonly<Record<string, QueryValue | undefined>>
): ExtraQuery {
  return Object.fromEntries(
    Object.entries(entries).filter((entry): entry is [string, QueryValue] => entry[1] !== undefined)
  );
}

export function requestFor<TOperation>(value: RequestFor<TOperation>): RequestFor<TOperation> {
  return value;
}

function isEntityId(value: unknown): value is EntityId {
  return typeof value === "string" || typeof value === "number";
}

function responseEntityId(value: EntityId, label: string): SevdeskId {
  try {
    return normalizeSevdeskId(value, label);
  } catch (error) {
    throw new SevdeskResponseValidationError(
      `sevdesk returned an invalid id for ${label}.`,
      {
        value
      },
      error
    );
  }
}
