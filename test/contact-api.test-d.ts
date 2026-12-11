import { expectRejectedCall } from "./type-assertions.js";
import {
  refs,
  rawEmbed,
  rawEnumCode,
  type ContactFieldSetting,
  type SevdeskClient,
  type SevdeskContact
} from "../src/index.js";

declare const client: SevdeskClient;
const { contacts } = client;
const { customFields, communicationWays, accounting } = contacts;
const addressList = await contacts.addresses.list({ embed: ["category", rawEmbed("future")] });
const addressId: string | undefined = addressList.data[0]?.id;
const offset: number = addressList.pagination.offset;
const ways = await communicationWays.list({
  type: "email",
  contact: refs.contact(7),
  main: false,
  embed: ["key"]
});
const semantic = ways.data[0]?.semantic.type;
if (semantic?.name === "EMAIL") {
  const known: true = semantic.known;
  const code: "EMAIL" = semantic.code;
  void [known, code];
}
await communicationWays.list({ type: rawEnumCode("CommunicationWayType", "FUTURE") });
const found = await contacts.listByCustomFieldValue({
  customFieldName: "Team",
  value: "A",
  setting: refs.contactCustomFieldSetting(5)
});
const matches: readonly SevdeskContact[] = found.data;
const count: number | undefined = (await contacts.getTabCounts(7)).data.parts;
await customFields.list({ embed: ["contactCustomFieldSetting"] });
await customFields.listPlaceholders({ objectName: "Email", subObjectName: "Invoice" });
const definition: ContactFieldSetting = (await customFields.settings.get(5)).data;
const referenced: number = (await customFields.settings.getReferenceCount(5)).data;
const updated = await accounting.update("7", 9, { creditorNumber: null });
for (const step of updated.steps) {
  if (step.operationId === "getAccountingContactById") {
    const owner: string | undefined = step.data?.[0]?.contact?.id;
    void owner;
  }
}
void [addressId, offset, matches, count, definition, referenced];

expectRejectedCall(communicationWays.list, { type: rawEnumCode("InvoiceType", "RE") });
expectRejectedCall(contacts.addresses.list, { embed: ["key"] });
expectRejectedCall(customFields.listPlaceholders, { objectName: "Email" });
expectRejectedCall(customFields.settings.create, { description: "Team" });
expectRejectedCall(customFields.settings.update, 5, {});
expectRejectedCall(customFields.settings.delete, 5, { confirm: false });
expectRejectedCall(accounting.list, { contact: refs.invoice(7) });
expectRejectedCall(accounting.update, 7, 9, {});
expectRejectedCall(accounting.update, 7, 9, { contact: refs.contact(3) });
expectRejectedCall(accounting.remove, 9, { confirm: true });
expectRejectedCall(accounting.remove, 7, 9);
