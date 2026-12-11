import { CommunicationWayType, refs, type SevdeskClient, type SevdeskIdInput } from "npmsevdesk";

// A team can match several contacts, so the search returns a collection.
export async function listTeam(client: SevdeskClient, team: string) {
  const settings = client.contacts.customFields.settings;
  const definitions = await settings.list({ limit: 50, countAll: true });
  const matches = await client.contacts.listByCustomFieldValue({
    customFieldName: "Team",
    value: team
  });
  const placeholders = await client.contacts.customFields.listPlaceholders({
    objectName: "Email",
    subObjectName: "Invoice"
  });
  return { definitions, matches, placeholders };
}

export async function contactOverview(client: SevdeskClient, contactId: SevdeskIdInput) {
  const contact = refs.contact(contactId);
  const [counts, emails, accounting] = await Promise.all([
    client.contacts.getTabCounts(contactId),
    client.contacts.communicationWays.list({
      contact,
      type: CommunicationWayType.EMAIL,
      main: true
    }),
    client.contacts.accounting.list({ contact, countAll: true })
  ]);
  return { counts: counts.data, emails, accounting };
}

// Embedding a contact adds details. Both lists still cover the whole tenant.
export async function firstContactPages(client: SevdeskClient) {
  return Promise.all([
    client.contacts.addresses.list({ limit: 25, embed: ["contact", "country"] }),
    client.contacts.customFields.list({
      limit: 25,
      embed: ["contact", "contactCustomFieldSetting"]
    })
  ]);
}

export async function inspectSetting(client: SevdeskClient, settingId: SevdeskIdInput) {
  const { settings } = client.contacts.customFields;
  const definition = await settings.get(settingId);
  const references = await settings.getReferenceCount(settingId);
  return { definition: definition.data, references: references.data };
}

export async function createTeamSetting(client: SevdeskClient) {
  return client.contacts.customFields.settings.create({ name: "Team" });
}

export async function describeTeamSetting(client: SevdeskClient, settingId: SevdeskIdInput) {
  return client.contacts.customFields.settings.update(settingId, { description: "Assigned team" });
}

// Check for references before deleting a field shared by contacts.
export async function deleteUnusedSetting(client: SevdeskClient, settingId: SevdeskIdInput) {
  const { settings } = client.contacts.customFields;
  if ((await settings.getReferenceCount(settingId)).data !== 0) {
    throw new Error("The field setting is still in use.");
  }
  return settings.delete(settingId, { confirm: true });
}

// Changing debtor or creditor numbers can affect DATEV exports.
export async function addAccountingDetails(
  client: SevdeskClient,
  contactId: SevdeskIdInput,
  debitorNumber: number
) {
  return client.contacts.accounting.create(contactId, { debitorNumber });
}

export async function changeCreditorNumber(
  client: SevdeskClient,
  contactId: SevdeskIdInput,
  accountingContactId: SevdeskIdInput,
  creditorNumber: number
) {
  return client.contacts.accounting.update(contactId, accountingContactId, { creditorNumber });
}

export async function removeAccountingDetails(
  client: SevdeskClient,
  contactId: SevdeskIdInput,
  accountingContactId: SevdeskIdInput
) {
  return client.contacts.accounting.remove(contactId, accountingContactId, { confirm: true });
}
