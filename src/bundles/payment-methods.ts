import type { SevdeskClient } from "../client/sevdesk-client.js";
import { normalizeNamed, requireCollection } from "../domain/normalizers.js";
import type { PaginatedDomainResult } from "../domain/results.js";
import { mapPaginatedResultData } from "../utils/result.js";
import { asRequest, pageQuery } from "./internal.js";
import type { CuratedRequestOptions, PageOptions } from "./types.js";

export type PaymentMethodListOptions = Pick<PageOptions, "limit" | "offset" | "countAll">;

export interface SevdeskPaymentMethod {
  readonly id: string;
  readonly objectName: "PaymentMethod";
  readonly name?: string | null;
  readonly text?: string | null;
  readonly electronicInvoiceId?: string | null;
  readonly translationCode?: string | null;
  readonly additionalInformation?: string | null;
  readonly create?: string;
  readonly update?: string;
}

export type PaymentMethodListResult = PaginatedDomainResult<
  "getPaymentMethods",
  readonly SevdeskPaymentMethod[]
>;

export class PaymentMethodsBundle {
  public constructor(private readonly client: SevdeskClient) {}
  public async list(
    options: PaymentMethodListOptions = {},
    requestOptions?: CuratedRequestOptions
  ): Promise<PaymentMethodListResult> {
    const result = await this.client.raw.paymentMethod.getPaymentMethods(
      asRequest<"getPaymentMethods">({ query: pageQuery(options, "payment methods") }, requestOptions)
    );
    return mapPaginatedResultData(
      result,
      requireCollection(result.data, "payment method").map((row) =>
        normalizeNamed(row, "PaymentMethod", "payment method")
      )
    );
  }
}
