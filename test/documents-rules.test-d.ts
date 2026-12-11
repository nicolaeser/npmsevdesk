import { expectRejectedCall } from "./type-assertions.js";
import {
  DocumentStatus,
  rawEmbed,
  refs,
  type DocumentListResult,
  type PaginationMetadata,
  type PrivateTransactionRuleDeleteResult,
  type SevdeskClient
} from "../src/index.js";
import type { DocumentsBundle, PrivateTransactionRulesBundle } from "../src/bundles-entry.js";

async function documentsAndRules(client: SevdeskClient) {
  const documents: DocumentsBundle = client.bundles.documents;
  const rules: PrivateTransactionRulesBundle = client.bundles.privateTransactionRules;
  const result: DocumentListResult = await documents.list({
    contact: refs.contact(7),
    embed: ["baseObject", rawEmbed("future")]
  });
  const doc = result.data[0]!;
  if (doc.statusKnown) {
    const status: "ACTIVE" = doc.status;
    const code: typeof DocumentStatus.ACTIVE = doc.statusCode;
    void [status, code];
  } else if (doc.statusKnown === false) {
    const status: "UNKNOWN" = doc.status;
    void status;
  }
  const pages: PaginationMetadata[] = [
    result.pagination,
    (await rules.list({ embed: ["sevClient"] })).pagination
  ];
  const created = await rules.create({ counterpartName: "Example" });
  const name: "PrivateTransactionRule" = created.data.objectName;
  const deleted: PrivateTransactionRuleDeleteResult = await rules.delete("5", { confirm: true });
  const operation: "deletePrivateTransactionRule" = deleted.operationId;
  void [pages, name, operation];

  expectRejectedCall(documents.list, { contact: refs.order(12) });
  expectRejectedCall(documents.list, { embed: ["bank"] });
  expectRejectedCall(rules.create, {});
  expectRejectedCall(rules.create, { paymentPurpose: null });
  expectRejectedCall(rules.delete, "invalid", { confirm: true });
  expectRejectedCall(rules.delete, 7);
}

void documentsAndRules;
