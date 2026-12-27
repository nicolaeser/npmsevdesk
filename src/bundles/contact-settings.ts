import type { SevdeskClient } from "../client/sevdesk-client.js";
import {
  normalizeNamed,
  requireCollection,
  requireObject,
  requireSingle
} from "../domain/normalizers.js";
import type { DomainResult, PaginatedDomainResult } from "../domain/results.js";
import type { components } from "../types/openapi.js";
import type { SevdeskIdInput } from "../types/references.js";
import { SevdeskConfigurationError } from "../utils/errors.js";
import { mapPaginatedResultData, mapResultData } from "../utils/result.js";
import { contactCount } from "./contact-queries.js";
import type { EmbedInput } from "./embed.js";
import {
  asRequest,
  assertKnownFields,
  numericId,
  pageQueryWithEmbed,
  requireMatchingResultId
} from "./internal.js";
import type {
  CuratedRequestOptions,
  PageOptions,
  RequireAtLeastOne,
  WorkflowActionReceipt
} from "./types.js";
import { workflowActionReceipt, workflowWriteOptions } from "./workflow.js";

type SettingWire = components["schemas"]["Model_ContactCustomFieldSettingResponse"];
export type ContactFieldSetting = Readonly<
  SettingWire & {
    id: string;
    objectName: "ContactCustomFieldSetting";
  }
>;
export type ContactFieldSettingListOptions = PageOptions<EmbedInput<"sevClient">>;
export interface ContactFieldSettingCreateInput {
  readonly name: string;
  readonly description?: string;
}
export type ContactFieldSettingUpdateInput = RequireAtLeastOne<
  Partial<ContactFieldSettingCreateInput>
>;

export class ContactFieldSettingsModule {
  public constructor(private readonly client: SevdeskClient) {}

  public async list(
    options: ContactFieldSettingListOptions = {},
    requestOptions?: CuratedRequestOptions
  ): Promise<PaginatedDomainResult<"getContactFieldSettings", readonly ContactFieldSetting[]>> {
    const result = await this.client.raw.contactField.getContactFieldSettings(
      asRequest<"getContactFieldSettings">(
        { query: pageQueryWithEmbed(options, "contact field settings") },
        requestOptions
      )
    );
    return mapPaginatedResultData(
      result,
      requireCollection(result.data, "contact field settings").map(normalizeSetting)
    );
  }

  public async get(
    settingId: SevdeskIdInput,
    requestOptions?: CuratedRequestOptions
  ): Promise<DomainResult<"getContactFieldSettingById", ContactFieldSetting>> {
    const path = settingPath(settingId);
    const result = await this.client.raw.contactField.getContactFieldSettingById(
      asRequest<"getContactFieldSettingById">({ path }, requestOptions)
    );
    const setting = normalizeSetting(requireSingle(result.data, "contact field setting"));
    return requireMatchingResultId(
      mapResultData(result, setting),
      path.contactCustomFieldSettingId
    );
  }

  public async getReferenceCount(
    settingId: SevdeskIdInput,
    requestOptions?: CuratedRequestOptions
  ): Promise<DomainResult<"getReferenceCount", number>> {
    const result = await this.client.raw.contactField.getReferenceCount(
      asRequest<"getReferenceCount">({ path: settingPath(settingId) }, requestOptions)
    );
    return mapResultData(result, contactCount(result.data, "contact field reference"));
  }

  public async create(
    input: ContactFieldSettingCreateInput,
    requestOptions?: CuratedRequestOptions
  ): Promise<DomainResult<"createContactFieldSetting", ContactFieldSetting>> {
    validateSetting(input, true);
    const result = await this.client.raw.contactField.createContactFieldSetting(
      asRequest<"createContactFieldSetting">(
        {
          body: {
            objectName: "ContactCustomFieldSetting",
            name: input.name,
            ...(input.description === undefined ? {} : { description: input.description })
          }
        },
        workflowWriteOptions(requestOptions)
      )
    );
    return mapResultData(
      result,
      normalizeSetting(requireObject(result.data, "contact field setting"))
    );
  }

  public async update(
    settingId: SevdeskIdInput,
    input: ContactFieldSettingUpdateInput,
    requestOptions?: CuratedRequestOptions
  ): Promise<DomainResult<"updateContactFieldSetting", ContactFieldSetting>> {
    assertKnownFields<ContactFieldSettingCreateInput>(
      input,
      { name: true, description: true },
      "Contact field setting update"
    );
    validateSetting(input, false);
    const path = settingPath(settingId);
    const result = await this.client.raw.contactField.updateContactFieldSetting(
      asRequest<"updateContactFieldSetting">(
        {
          path,
          body: {
            ...(input.name === undefined ? {} : { name: input.name }),
            ...(input.description === undefined ? {} : { description: input.description })
          }
        },
        workflowWriteOptions(requestOptions)
      )
    );
    const setting = normalizeSetting(requireObject(result.data, "contact field setting"));
    return requireMatchingResultId(
      mapResultData(result, setting),
      path.contactCustomFieldSettingId
    );
  }

  public async delete(
    settingId: SevdeskIdInput,
    options: { readonly confirm: true },
    requestOptions?: CuratedRequestOptions
  ): Promise<WorkflowActionReceipt<"deleteContactFieldSetting">> {
    if (options?.confirm !== true) {
      throw new SevdeskConfigurationError(
        "Deleting a contact field setting requires { confirm: true }."
      );
    }
    const result = await this.client.raw.contactField.deleteContactFieldSetting(
      asRequest<"deleteContactFieldSetting">(
        { path: settingPath(settingId) },
        workflowWriteOptions(requestOptions)
      )
    );
    return workflowActionReceipt("deleteContactFieldSetting", result);
  }
}

function settingPath(id: SevdeskIdInput) {
  return { contactCustomFieldSettingId: numericId(id, "contact field setting") };
}

function normalizeSetting(value: SettingWire): ContactFieldSetting {
  return normalizeNamed(value, "ContactCustomFieldSetting", "contact field setting");
}

function validateSetting(input: Partial<ContactFieldSettingCreateInput>, create: boolean): void {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new SevdeskConfigurationError("Expected a contact field setting object.");
  }
  if (
    (create || input.name !== undefined) &&
    (typeof input.name !== "string" || input.name.trim() === "")
  ) {
    throw new SevdeskConfigurationError("A contact field setting requires a non-empty name.");
  }
  if (input.description !== undefined && typeof input.description !== "string") {
    throw new SevdeskConfigurationError("A contact field description must be a string.");
  }
  if (input.name === undefined && input.description === undefined) {
    throw new SevdeskConfigurationError("A contact field setting update must change a field.");
  }
}
