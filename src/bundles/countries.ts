import type { SevdeskClient } from "../client/sevdesk-client.js";
import { normalizeNamed, requireCollection } from "../domain/normalizers.js";
import type { PaginatedDomainResult } from "../domain/results.js";
import { SevdeskLookupAmbiguityError, SevdeskLookupNotFoundError } from "../lookup/errors.js";
import type { components, operations } from "../types/openapi.js";
import type { ResultFor } from "../types/operation.js";
import { normalizeSevdeskId } from "../types/references.js";
import { SevdeskConfigurationError, SevdeskResponseValidationError } from "../utils/errors.js";
import { fetchAll, type FetchAllResult } from "../utils/pagination.js";
import { mapPaginatedResultData } from "../utils/result.js";
import { asRequest, pageQuery } from "./internal.js";
import type { CuratedRequestOptions, PageOptions } from "./types.js";

type CountryWire = components["schemas"]["Model_StaticCountryResponse"];
type CountryPage = ResultFor<operations["getStaticCountries"]>;
type CountryEvidence = Omit<FetchAllResult<CountryPage>, "items">;

const COUNTRY_PAGE_SIZE = 1_000;
const englishCountryNames = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });

export type CountryListOptions = Pick<PageOptions, "limit" | "offset" | "countAll">;

export interface SevdeskCountry {
  readonly id: string;
  readonly objectName: "StaticCountry";
  readonly code: string | null;
  readonly name?: string | null;
  readonly nameEn?: string | null;
  readonly translationCode?: string | null;
  readonly locale?: string | null;
  readonly priority?: string | null;
  readonly additionalInformation?: string | null;
}

export type SevdeskIsoCountry = SevdeskCountry & { readonly code: string };

export interface SevdeskCountryTable {
  readonly codeById: Readonly<Record<string, string | undefined>>;
  readonly idByCode: Readonly<Record<string, string | undefined>>;
  readonly ambiguousCodes: readonly string[];
}

export type CountryListResult = PaginatedDomainResult<
  "getStaticCountries",
  readonly SevdeskCountry[]
>;

export interface CountryTableResult extends CountryEvidence {
  readonly data: SevdeskCountryTable;
}

export interface CountryResult extends CountryEvidence {
  readonly data: SevdeskIsoCountry;
}

export class CountriesBundle {
  public constructor(private readonly client: SevdeskClient) {}
  public async list(
    options: CountryListOptions = {},
    requestOptions?: CuratedRequestOptions
  ): Promise<CountryListResult> {
    const result = await this.fetchPage(options, requestOptions);
    return mapPaginatedResultData(
      result,
      requireCollection(result.data, "country").map(normalizeCountry)
    );
  }
  public async getTable(requestOptions?: CuratedRequestOptions): Promise<CountryTableResult> {
    const { rowsByCode, evidence } = await this.readAll(requestOptions);
    const codeById: Record<string, string> = {};
    const idByCode: Record<string, string> = {};
    const ambiguousCodes: string[] = [];
    for (const [code, rows] of rowsByCode) {
      for (const row of rows) {
        const id = countryId(row);
        if (id !== undefined) codeById[id] = code;
      }
      const own = ownRow(code, rows);
      if (own === undefined) ambiguousCodes.push(code);
      else idByCode[code] = own.id;
    }
    return { data: { codeById, idByCode, ambiguousCodes }, ...evidence };
  }
  public async getByCode(
    code: string,
    requestOptions?: CuratedRequestOptions
  ): Promise<CountryResult> {
    const iso = isoCountryCode(code);
    if (iso === undefined) {
      throw new SevdeskConfigurationError("country code must be an ISO 3166-1 alpha-2 code.");
    }
    const { rowsByCode, evidence } = await this.readAll(requestOptions);
    const rows = rowsByCode.get(iso);
    if (rows === undefined) {
      throw new SevdeskLookupNotFoundError("StaticCountry", { code: iso }, evidence.pages);
    }
    const own = ownRow(iso, rows);
    if (own === undefined) {
      throw new SevdeskLookupAmbiguityError("StaticCountry", { code: iso }, rows, evidence.pages);
    }
    return { data: own, ...evidence };
  }
  private fetchPage(
    options: CountryListOptions,
    requestOptions: CuratedRequestOptions | undefined
  ): Promise<CountryPage> {
    return this.client.raw.staticCountry.getStaticCountries(
      asRequest<"getStaticCountries">({ query: pageQuery(options, "countries") }, requestOptions)
    );
  }
  private async readAll(requestOptions: CuratedRequestOptions | undefined): Promise<{
    readonly rowsByCode: ReadonlyMap<string, readonly CountryWire[]>;
    readonly evidence: CountryEvidence;
  }> {
    const { items, ...evidence } = await fetchAll((page) => this.fetchPage(page, requestOptions), {
      limit: COUNTRY_PAGE_SIZE
    });
    const rowsByCode = new Map<string, CountryWire[]>();
    for (const row of items) {
      const code = isoCountryCode(row?.code);
      if (code === undefined) continue;
      const rows = rowsByCode.get(code);
      if (rows === undefined) rowsByCode.set(code, [row]);
      else rows.push(row);
    }
    if (rowsByCode.size === 0) {
      throw new SevdeskResponseValidationError("sevdesk returned no usable country list.", {
        value: evidence.json
      });
    }
    return { rowsByCode, evidence };
  }
}

function ownRow(code: string, rows: readonly CountryWire[]): SevdeskIsoCountry | undefined {
  if (rows.some((row) => countryId(row) === undefined)) return undefined;
  const officialName = englishCountryNames.of(code);
  const candidates =
    rows.length === 1
      ? rows
      : rows.filter(
          (row) => typeof row.nameEn === "string" && row.nameEn.trim() === officialName
        );
  const [own] = candidates;
  return own === undefined || candidates.length > 1 ? undefined : { ...normalizeCountry(own), code };
}

function normalizeCountry(value: CountryWire): SevdeskCountry {
  const country = normalizeNamed(value, "StaticCountry", "country");
  return { ...country, code: isoCountryCode(country.code) ?? null };
}

function countryId(row: CountryWire): string | undefined {
  if (row.objectName !== undefined && row.objectName !== "StaticCountry") return undefined;
  try {
    return String(normalizeSevdeskId(row.id, "static country"));
  } catch {
    return undefined;
  }
}

function isoCountryCode(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const code = value.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return undefined;
  return code === "EL" ? "GR" : code;
}
