import type { SevdeskClient } from "../client/sevdesk-client.js";
import { normalizeNamed, parseBoolean, requireObject } from "../domain/normalizers.js";
import type { DomainResult } from "../domain/results.js";
import type { components } from "../types/openapi.js";
import { mapResultData } from "../utils/result.js";
import { asRequest } from "./internal.js";
import type { CuratedRequestOptions } from "./types.js";

type CompanyWire = components["schemas"]["Model_SevClientResponse"];
type CompanyFlag = "smallSettlement" | "showNet" | "printDeliveryDate";

export type SevdeskCompany = Readonly<Omit<CompanyWire, CompanyFlag>> & {
  readonly [TFlag in CompanyFlag]?: boolean;
};

export type CompanyResult = DomainResult<"getSevClient", SevdeskCompany>;

export class CompanyBundle {
  public constructor(private readonly client: SevdeskClient) {}
  public async get(requestOptions?: CuratedRequestOptions): Promise<CompanyResult> {
    const result = await this.client.raw.sevClient.getSevClient(
      asRequest<"getSevClient">({}, requestOptions)
    );
    return mapResultData(result, normalizeCompany(requireObject(result.data, "company")));
  }
}

function normalizeCompany(value: CompanyWire): SevdeskCompany {
  const { smallSettlement, showNet, printDeliveryDate, ...company } = normalizeNamed(
    value,
    "SevClient",
    "company"
  );
  return {
    ...company,
    ...companyFlag("smallSettlement", smallSettlement),
    ...companyFlag("showNet", showNet),
    ...companyFlag("printDeliveryDate", printDeliveryDate)
  };
}

function companyFlag(name: CompanyFlag, value: unknown): { readonly [TFlag in CompanyFlag]?: boolean } {
  const flag = parseBoolean(value);
  return flag === undefined ? {} : { [name]: flag };
}
