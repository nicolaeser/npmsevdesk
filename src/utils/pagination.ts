import { hash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
  validatePaginationLimit,
  validatePaginationOffset,
  validatePositiveSafeInteger
} from "./validation.js";

export interface PaginationRequest {
  readonly limit: number;
  readonly offset: number;
  readonly countAll: true;
}

export interface PaginationOptions {
  readonly limit?: number;
  readonly offset?: number;
  readonly maxPages?: number;
}

export interface PageLike<TItem = unknown> {
  readonly data: readonly TItem[] | undefined;
  readonly json: unknown;
  readonly raw: unknown;
  readonly pagination?: {
    readonly total?: number;
  };
}

export type PageItem<TPage extends PageLike> = NonNullable<TPage["data"]>[number];

export interface FetchAllResult<TPage extends PageLike> {
  readonly items: readonly PageItem<TPage>[];
  readonly pages: readonly TPage[];
  readonly json: readonly TPage["json"][];
  readonly raw: readonly TPage["raw"][];
}

function repeatedPage(): RangeError {
  return new RangeError("Pagination returned repeated data. The server may be ignoring the offset.");
}

function rememberEntity(item: unknown, seen: Map<string, Set<string>>): boolean {
  if (item === null || typeof item !== "object" || !("id" in item)) return false;
  if (typeof item.id !== "number" && typeof item.id !== "string") return false;
  const rawId = String(item.id);
  const decimal = rawId.trim();
  const id = /^\d+$/.test(decimal) ? decimal.replace(/^0+(?=\d)/, "") : rawId;
  const name = "objectName" in item && typeof item.objectName === "string" ? item.objectName : "";
  const names = seen.get(id);
  if (!names) seen.set(id, new Set([name]));
  else if (!name || names.has("") || names.has(name)) throw repeatedPage();
  else names.add(name);
  return true;
}

function pageFingerprint(data: readonly unknown[]): string | undefined {
  try {
    const json = JSON.stringify(data, (_key, value: unknown) => {
      if (value === null || typeof value === "string" || typeof value === "boolean") return value;
      if (typeof value === "number" && Number.isFinite(value)) return value;
      if (Array.isArray(value)) return value;
      if (typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) {
        throw new TypeError("Non-JSON pagination row.");
      }
      return Object.fromEntries(
        Object.keys(value).sort().map((key) => [key, Reflect.get(value, key)])
      );
    });
    return hash("sha256", json);
  } catch {
    return undefined;
  }
}

export async function* paginate<TPage extends PageLike>(
  fetchPage: (request: PaginationRequest) => Promise<TPage>,
  options: PaginationOptions = {}
): AsyncGenerator<TPage, void, undefined> {
  const limit = validatePaginationLimit(options.limit ?? 100);
  let offset = validatePaginationOffset(options.offset ?? 0);
  const maxPages = validatePositiveSafeInteger(options.maxPages ?? 10_000, "maximum page count");
  const entities = new Map<string, Set<string>>();
  const fingerprints = new Set<string>();
  const customPages: (readonly unknown[])[] = [];
  let expectedTotal: number | undefined;
  for (let pageNumber = 0; pageNumber < maxPages; pageNumber += 1) {
    const page = await fetchPage({ limit, offset, countAll: true });
    if (!Array.isArray(page.data)) {
      throw new TypeError("The paginated sevdesk operation did not return an objects array.");
    }
    const returned = page.data.length;
    const total = page.pagination?.total;
    if (total !== undefined) {
      if (!Number.isSafeInteger(total) || total < 0) {
        throw new RangeError("Pagination requires a nonnegative safe integer total.");
      }
      if (expectedTotal !== undefined && expectedTotal !== total) {
        throw new RangeError("The reported pagination total changed during the scan.");
      }
      expectedTotal = total;
    }
    if (
      expectedTotal !== undefined &&
      offset + returned > expectedTotal &&
      (returned > 0 || pageNumber > 0)
    ) {
      throw new RangeError("Pagination returned more rows than the reported total.");
    }
    if (returned === 0) {
      if (expectedTotal !== undefined && offset < expectedTotal) {
        throw new RangeError("Pagination returned an empty page before reaching the reported total.");
      }
      yield page;
      return;
    }

    offset = validatePaginationOffset(offset + returned);
    let hasIds = false;
    for (const row of page.data) {
      if (rememberEntity(row, entities)) hasIds = true;
    }
    if (!hasIds) {
      const fingerprint = pageFingerprint(page.data);
      if (fingerprint === undefined) {
        if (customPages.some((rows) => isDeepStrictEqual(rows, page.data))) throw repeatedPage();
        customPages.push(page.data);
      } else {
        if (fingerprints.has(fingerprint)) throw repeatedPage();
        fingerprints.add(fingerprint);
      }
    }

    yield page;
    if (offset === expectedTotal) return;
  }
  throw new RangeError(
    `Pagination exceeded ${maxPages} pages; the server may be ignoring the offset.`
  );
}

export async function fetchAll<TPage extends PageLike>(
  fetchPage: (request: PaginationRequest) => Promise<TPage>,
  options: PaginationOptions = {}
): Promise<FetchAllResult<TPage>> {
  const items: PageItem<TPage>[] = [];
  const pages: TPage[] = [];
  for await (const page of paginate(fetchPage, options)) {
    pages.push(page);
    items.push(...((page.data ?? []) as readonly PageItem<TPage>[]));
  }
  return {
    items,
    pages,
    json: pages.map((page) => page.json),
    raw: pages.map((page) => page.raw)
  };
}
