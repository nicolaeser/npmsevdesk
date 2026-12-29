import { BaseResource } from "../base-resource.js";
import type { operations } from "../../types/openapi.js";
import type { RequestFor, ResultFor } from "../../types/operation.js";

export class StaticCountryResource extends BaseResource {
  getStaticCountries(
    request: RequestFor<operations["getStaticCountries"]> = {}
  ): Promise<ResultFor<operations["getStaticCountries"]>> {
    return this.call("getStaticCountries", request);
  }
}
