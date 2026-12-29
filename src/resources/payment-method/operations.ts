import { BaseResource } from "../base-resource.js";
import type { operations } from "../../types/openapi.js";
import type { RequestFor, ResultFor } from "../../types/operation.js";

export class PaymentMethodResource extends BaseResource {
  getPaymentMethods(
    request: RequestFor<operations["getPaymentMethods"]> = {}
  ): Promise<ResultFor<operations["getPaymentMethods"]>> {
    return this.call("getPaymentMethods", request);
  }
}
