import type { SevdeskClient } from "../client/sevdesk-client.js";
import { normalizeNamed, requireCollection } from "../domain/normalizers.js";
import type { PaginatedDomainResult } from "../domain/results.js";
import { normalizeStatus, type NormalizedStatus } from "../domain/status.js";
import { DocumentStatus } from "../enums/domain-enums.js";
import type { components } from "../types/openapi.js";
import type { SevdeskIdInput, SevdeskReference } from "../types/references.js";
import { SevdeskConfigurationError } from "../utils/errors.js";
import { mapPaginatedResultData } from "../utils/result.js";
import type { EmbedInput } from "./embed.js";
import { mapFileResult } from "./export-queries.js";
import { asRequest, numericId, pageQueryWithEmbed, wireReference } from "./internal.js";
import type { CuratedRequestOptions, PageOptions } from "./types.js";

type DocumentWire = components["schemas"]["Model_DocumentResponse"];

export type DocumentEmbedInput = EmbedInput<
  "baseObject" | "createUser" | "folder" | "object" | "sevClient" | "updateUser"
>;

export interface DocumentListOptions extends PageOptions<DocumentEmbedInput> {
  readonly contact?: SevdeskReference<"Contact">;
}

export type SevdeskDocument = Readonly<
  Omit<DocumentWire, "id" | "objectName" | "status"> & {
    readonly id: string;
    readonly objectName: "Document";
  } & (
      | NormalizedStatus<"ACTIVE", typeof DocumentStatus.ACTIVE>
      | { readonly status?: never; readonly statusCode?: never; readonly statusKnown?: never }
    )
>;

export type DocumentListResult = PaginatedDomainResult<"getDocuments", readonly SevdeskDocument[]>;

export class DocumentsBundle {
  public constructor(private readonly client: SevdeskClient) {}

  public async list(
    options: DocumentListOptions = {},
    requestOptions?: CuratedRequestOptions
  ): Promise<DocumentListResult> {
    const { contact } = options;
    if (contact !== undefined && contact?.objectName !== "Contact") {
      throw new SevdeskConfigurationError("Document filter requires a Contact reference.");
    }
    const result = await this.client.raw.document.getDocuments(
      asRequest<"getDocuments">(
        {
          query: {
            ...pageQueryWithEmbed(options, "documents list"),
            ...(contact === undefined ? {} : { contact: wireReference(contact) })
          }
        },
        requestOptions
      )
    );
    return mapPaginatedResultData(
      result,
      requireCollection(result.data, "document").map(normalizeDocument)
    );
  }
  public download(documentId: SevdeskIdInput, requestOptions?: CuratedRequestOptions) {
    return mapFileResult(
      this.client.raw.document.downloadDocument(
        asRequest<"downloadDocument">(
          { path: { documentId: numericId(documentId, "document") } },
          requestOptions
        )
      ),
      "sevdesk returned no file for this document."
    );
  }
}

function normalizeDocument(value: DocumentWire): SevdeskDocument {
  const { status, ...document } = normalizeNamed(value, "Document", "document");
  if (status == null) return document;
  return {
    ...document,
    ...normalizeStatus(status, { [DocumentStatus.ACTIVE]: "ACTIVE" } as const, "document")
  };
}
