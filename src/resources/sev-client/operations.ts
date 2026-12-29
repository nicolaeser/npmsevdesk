import { BaseResource } from "../base-resource.js";
import type { operations } from "../../types/openapi.js";
import type { RequestFor, ResultFor } from "../../types/operation.js";

export class SevClientResource extends BaseResource {
  getSevClient(
    request: RequestFor<operations["getSevClient"]> = {}
  ): Promise<ResultFor<operations["getSevClient"]>> {
    return this.call("getSevClient", request);
  }
}
