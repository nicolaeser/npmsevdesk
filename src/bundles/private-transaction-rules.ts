import type { SevdeskClient } from "../client/sevdesk-client.js";
import { normalizeNamed, requireCollection } from "../domain/normalizers.js";
import type { DomainResult, PaginatedDomainResult } from "../domain/results.js";
import type { components } from "../types/openapi.js";
import type { SevdeskIdInput } from "../types/references.js";
import { SevdeskConfigurationError } from "../utils/errors.js";
import { mapPaginatedResultData, mapResultData } from "../utils/result.js";
import type { EmbedInput } from "./embed.js";
import { asRequest, numericId, pageQueryWithEmbed } from "./internal.js";
import type {
  CuratedRequestOptions,
  PageOptions,
  RequireAtLeastOne,
  WorkflowActionReceipt
} from "./types.js";
import { workflowActionReceipt, workflowWriteOptions } from "./workflow.js";

type RuleWire = components["schemas"]["Model_PrivateTransactionRuleResponse"];

export type SevdeskPrivateTransactionRule = Readonly<
  Omit<RuleWire, "id" | "objectName"> & {
    readonly id: string;
    readonly objectName: "PrivateTransactionRule";
  }
>;

export type PrivateTransactionRuleListOptions = PageOptions<EmbedInput<"sevClient">>;

export type PrivateTransactionRuleCreateInput = RequireAtLeastOne<{
  readonly paymentPurpose: string;
  readonly counterpartName: string;
}>;

export type PrivateTransactionRuleListResult = PaginatedDomainResult<
  "listPrivateTransactionRules",
  readonly SevdeskPrivateTransactionRule[]
>;
export type CreatedPrivateTransactionRuleResult = DomainResult<
  "createPrivateTransactionRule",
  SevdeskPrivateTransactionRule
>;
export type PrivateTransactionRuleDeleteResult =
  WorkflowActionReceipt<"deletePrivateTransactionRule">;

export class PrivateTransactionRulesBundle {
  public constructor(private readonly client: SevdeskClient) {}

  public async list(
    options: PrivateTransactionRuleListOptions = {},
    requestOptions?: CuratedRequestOptions
  ): Promise<PrivateTransactionRuleListResult> {
    const result = await this.client.raw.privateTransactionRule.listPrivateTransactionRules(
      asRequest<"listPrivateTransactionRules">(
        { extraQuery: pageQueryWithEmbed(options, "private transaction rules list") },
        requestOptions
      )
    );
    return mapPaginatedResultData(
      result,
      requireCollection(result.data, "private transaction rule").map(normalizeRule)
    );
  }

  public async create(
    input: PrivateTransactionRuleCreateInput,
    requestOptions?: CuratedRequestOptions
  ): Promise<CreatedPrivateTransactionRuleResult> {
    const { paymentPurpose, counterpartName } = input ?? {};
    if (
      (paymentPurpose === undefined && counterpartName === undefined) ||
      [paymentPurpose, counterpartName].some(
        (field) => field !== undefined && (typeof field !== "string" || field.trim() === "")
      )
    ) {
      throw new SevdeskConfigurationError(
        "Provide a non-empty paymentPurpose, counterpartName or both."
      );
    }
    const result = await this.client.raw.privateTransactionRule.createPrivateTransactionRule(
      asRequest<"createPrivateTransactionRule">(
        {
          body: {
            objectName: "PrivateTransactionRule",
            ...(paymentPurpose === undefined ? {} : { paymentPurpose }),
            ...(counterpartName === undefined ? {} : { counterpartName })
          }
        },
        workflowWriteOptions(requestOptions)
      )
    );
    return mapResultData(result, normalizeRule(result.data));
  }

  public async delete(
    ruleId: SevdeskIdInput,
    options: { readonly confirm: true },
    requestOptions?: CuratedRequestOptions
  ): Promise<PrivateTransactionRuleDeleteResult> {
    if (options?.confirm !== true) {
      throw new SevdeskConfigurationError(
        "privateTransactionRules.delete requires { confirm: true }."
      );
    }
    const result = await this.client.raw.privateTransactionRule.deletePrivateTransactionRule(
      asRequest<"deletePrivateTransactionRule">(
        { path: { id: numericId(ruleId, "private transaction rule") } },
        workflowWriteOptions(requestOptions)
      )
    );
    return workflowActionReceipt("deletePrivateTransactionRule", result);
  }
}

function normalizeRule(value: RuleWire): SevdeskPrivateTransactionRule {
  return normalizeNamed(value, "PrivateTransactionRule", "private transaction rule");
}
