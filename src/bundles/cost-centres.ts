import type { SevdeskClient } from "../client/sevdesk-client.js";
import type { SevdeskCostCentre } from "../domain/models.js";
import {
  normalizeCostCentre,
  requireCollection,
  requireSingle,
  type CostCentreWire
} from "../domain/normalizers.js";
import type { CostCentreLookupResult } from "../lookup/types.js";
import type { PaginatedSevdeskResult } from "../types/pagination-result.js";
import type { SevdeskIdInput } from "../types/references.js";
import type { SevdeskResult } from "../types/result.js";
import { SevdeskConfigurationError } from "../utils/errors.js";
import { mapPaginatedResultData, mapResultData } from "../utils/result.js";
import type { RawEmbed } from "./embed.js";
import {
  assertKnownFields,
  numericId,
  pageQueryWithEmbed,
  requireMatchingResultId
} from "./internal.js";
import type { CuratedRequestOptions, PageOptions, RequireAtLeastOne } from "./types.js";
import { workflowWriteOptions } from "./workflow.js";

export type { SevdeskCostCentre } from "../domain/models.js";

export interface CostCentreCreateInput {
  readonly number: string;
  readonly name: string;
  readonly color?: string;
}

export type CostCentreUpdateInput = RequireAtLeastOne<CostCentreCreateInput>;
export type CostCentreListOptions = PageOptions<RawEmbed>;

export type CostCentreListResult = PaginatedSevdeskResult<
  { readonly objects: readonly CostCentreWire[]; readonly total?: number | string },
  readonly SevdeskCostCentre[],
  undefined
>;

type CostCentreWriteJson = { readonly objects: CostCentreWire | readonly CostCentreWire[] };
export type CostCentreWriteResult = SevdeskResult<
  CostCentreWriteJson,
  SevdeskCostCentre,
  CostCentreUpdateInput
>;

export type CostCentreDeleteResult = SevdeskResult<unknown, unknown, undefined> & {
  readonly performed: true;
  readonly status: number;
};

const PATH = "/CostCentre";

export class CostCentresBundle {
  public constructor(private readonly client: SevdeskClient) {}

  public async list(
    options: CostCentreListOptions = {},
    requestOptions?: CuratedRequestOptions
  ): Promise<CostCentreListResult> {
    const result = await this.client.request<CostCentreListResult["json"], undefined>({
      method: "GET",
      path: PATH,
      query: pageQueryWithEmbed(options, "cost centres"),
      retrySafe: true,
      ...(requestOptions === undefined ? {} : { options: requestOptions })
    });
    const data = requireCollection(result.data, "cost centre").map(normalizeCostCentre);
    return mapPaginatedResultData(result, data);
  }

  public get(
    id: SevdeskIdInput,
    requestOptions?: CuratedRequestOptions
  ): Promise<CostCentreLookupResult> {
    return this.client.lookup.costCentre({ id }, requestOptions);
  }

  public async create(
    input: CostCentreCreateInput,
    requestOptions?: CuratedRequestOptions
  ): Promise<CostCentreWriteResult> {
    return this.save(writeFields(input, true), requestOptions);
  }

  public async update(
    id: SevdeskIdInput,
    input: CostCentreUpdateInput,
    requestOptions?: CuratedRequestOptions
  ): Promise<CostCentreWriteResult> {
    const target = numericId(id, "cost centre");
    assertKnownFields<CostCentreCreateInput>(
      input,
      { name: true, number: true, color: true },
      "Cost centre update"
    );
    const result = await this.save(writeFields(input, false), requestOptions, target);
    return requireMatchingResultId(result, target);
  }

  public async delete(
    id: SevdeskIdInput,
    options: { readonly confirm: true },
    requestOptions?: CuratedRequestOptions
  ): Promise<CostCentreDeleteResult> {
    if (options?.confirm !== true) {
      throw new SevdeskConfigurationError("costCentres.delete requires { confirm: true }.");
    }
    const result = await this.client.request<unknown, undefined>({
      method: "DELETE",
      path: PATH + "/" + numericId(id, "cost centre"),
      retrySafe: false,
      options: workflowWriteOptions(requestOptions)
    });
    return { ...result, performed: true, status: result.response.status };
  }

  private async save(
    body: CostCentreUpdateInput,
    requestOptions: CuratedRequestOptions | undefined,
    target?: number
  ): Promise<CostCentreWriteResult> {
    const result = await this.client.request<CostCentreWriteJson, CostCentreUpdateInput>({
      method: target === undefined ? "POST" : "PUT",
      path: target === undefined ? PATH : PATH + "/" + target,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      retrySafe: false,
      options: workflowWriteOptions(requestOptions)
    });
    const value = Array.isArray(result.data) ? requireSingle(result.data, "cost centre") : result.data;
    return mapResultData(result, normalizeCostCentre(value));
  }
}

function writeFields(input: CostCentreUpdateInput, creating: boolean): CostCentreUpdateInput {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new SevdeskConfigurationError("Cost centre fields must be an object.");
  }
  const { name, number, color } = input;
  if (creating || name !== undefined) requireText(name, "name");
  if (creating || number !== undefined) requireText(number, "number");
  if (color !== undefined) requireText(color, "color");
  const optionalColor = color === undefined ? {} : { color };
  if (name !== undefined) {
    return { name, ...(number === undefined ? {} : { number }), ...optionalColor };
  }
  if (number !== undefined) return { number, ...optionalColor };
  if (color !== undefined) return { color };
  throw new SevdeskConfigurationError("Cost centre update must change at least one field.");
}

function requireText(value: unknown, field: string): void {
  if (typeof value !== "string" || value.trim() === "") {
    throw new SevdeskConfigurationError(`Cost centre ${field} must be a non-empty string.`);
  }
}
