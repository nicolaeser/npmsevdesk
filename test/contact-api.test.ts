import axios, { type InternalAxiosRequestConfig } from "axios";
import { describe, expect, it } from "vitest";
import {
  createSevdeskClient,
  refs,
  SevdeskConfigurationError,
  SevdeskContactChildOwnershipError,
  SevdeskResponseValidationError,
  SevdeskServerError
} from "../src/index.js";
import { adapter, jsonResponse, requestJson, responseError } from "./helpers.js";

const contact = { id: "4", objectName: "Contact" };
const account = { id: "8", objectName: "AccountingContact", contact, debitorNumber: "10001" };
const setting = { id: "6", objectName: "ContactCustomFieldSetting", name: "Team" };
const unsafe = { retry: { attempts: 3, unsafe: true }, timeoutMs: 2145 };

function fixture(...responses: unknown[]) {
  const calls: string[] = [];
  const writes: unknown[] = [];
  const configs: InternalAxiosRequestConfig[] = [];
  const client = createSevdeskClient({
    apiToken: "fixture",
    retries: { unsafeOperations: true, baseDelayMs: 1, attempts: 3 },
    axiosInstance: axios.create({
      adapter: adapter((config) => {
        const { search } = new URL(axios.getUri(config));
        calls.push(`${config.method} ${config.url}${decodeURIComponent(search)}`);
        configs.push(config);
        if (config.method !== "get") writes.push(requestJson(config));
        if (responses.length === 0) throw new Error("Unplanned call");
        const response = responses.shift();
        if (response === 500) throw responseError(config, 500, {});
        return jsonResponse(config, response);
      })
    })
  });
  return { contacts: client.contacts, calls, writes, configs };
}

describe("contact collections and search", () => {
  it("uses typed collection options and preserves wire data alongside normalized identities and codes", async () => {
    const { contacts, calls } = fixture(
      { objects: [{ id: 8, objectName: "ContactAddress" }], total: 14 },
      {
        objects: [
          { id: 9, type: "EMAIL" },
          { id: 10, type: "FUTURE" }
        ]
      },
      { objects: [{ id: 11, objectName: "ContactCustomField", value: "A" }] },
      { objects: [{ ...contact, status: "1000" }] },
      { invoices: 3, parts: "0" }
    );
    const addresses = await contacts.addresses.list({
      limit: 1,
      offset: 2,
      countAll: true,
      embed: ["contact", "country"]
    });
    expect(addresses.data[0]?.id).toBe("8");
    expect(addresses.objects[0]?.id).toBe(8);
    expect(addresses.pagination).toMatchObject({ total: 14, nextOffset: 3, returned: 1 });
    const ways = await contacts.communicationWays.list({
      contact: refs.contact(4),
      type: "email",
      main: false,
      embed: ["key"]
    });
    expect(ways.data.map((way) => way.semantic.type)).toEqual([
      { name: "EMAIL", code: "EMAIL", known: true },
      { name: "UNKNOWN", code: "FUTURE", known: false }
    ]);
    expect(ways.raw.data.objects[1]).toEqual({ id: 10, type: "FUTURE" });
    const fields = await contacts.customFields.list({ embed: ["contactCustomFieldSetting"] });
    expect(fields.data[0]).toMatchObject({ id: "11", value: "A" });
    expect(fields.json.objects[0]?.id).toBe(11);
    const matches = await contacts.listByCustomFieldValue({
      customFieldName: "Team",
      setting: refs.contactCustomFieldSetting(6),
      value: "A"
    });
    expect(matches.data[0]).toMatchObject({ status: "ACTIVE", statusCode: 1000 });
    expect(matches.objects?.[0]?.status).toBe("1000");
    expect(matches.pagination.returned).toBe(1);
    const counts = await contacts.getTabCounts("4");
    expect(counts.data).toEqual({ invoices: 3, parts: 0 });
    expect(counts.raw.data.parts).toBe("0");
    expect(calls).toEqual([
      "get /ContactAddress?limit=1&offset=2&countAll=true&embed=contact,country",
      "get /CommunicationWay?embed=key&contact[id]=4&contact[objectName]=Contact&main=0&type=EMAIL",
      "get /ContactCustomField?embed=contactCustomFieldSetting",
      "get /Contact/Factory/findContactsByCustomFieldValue?value=A&customFieldName=Team&customFieldSetting[id]=6&customFieldSetting[objectName]=ContactCustomFieldSetting",
      "get /Contact/4/getTabsItemCount"
    ]);
  });

  it("prevents a contact update if the initial read returned another contact", async () => {
    const { contacts, writes } = fixture({
      objects: [{ ...contact, name: "Example", status: "1000" }]
    });
    await expect(
      contacts.update(5, { kind: "organisation", description: "New" })
    ).rejects.toMatchObject({
      failedOperationId: "getContactById",
      cause: expect.any(SevdeskResponseValidationError),
      completedSteps: []
    });
    expect(writes).toHaveLength(0);
  });

  it("checks page bounds, object identities, response counts and collection shapes", async () => {
    const { contacts, calls } = fixture(
      { objects: [{ id: 7, objectName: "Order" }] },
      { objects: [{ id: 8, type: {} }] },
      { objects: {} },
      { parts: "-1" }
    );
    await expect(contacts.addresses.list({ limit: 0 })).rejects.toBeInstanceOf(
      SevdeskConfigurationError
    );
    await expect(
      contacts.listByCustomFieldValue({ value: "A", customFieldName: " " })
    ).rejects.toBeInstanceOf(SevdeskConfigurationError);
    const wrongReference = refs.invoice(4) as never;
    await expect(contacts.accounting.list({ contact: wrongReference })).rejects.toBeInstanceOf(
      SevdeskConfigurationError
    );
    await expect(
      contacts.communicationWays.list({ contact: wrongReference })
    ).rejects.toBeInstanceOf(SevdeskConfigurationError);
    await expect(
      contacts.listByCustomFieldValue({ value: "A", customFieldName: "Team", setting: wrongReference })
    ).rejects.toBeInstanceOf(SevdeskConfigurationError);
    expect(calls).toHaveLength(0);
    await expect(contacts.addresses.list()).rejects.toBeInstanceOf(SevdeskResponseValidationError);
    await expect(contacts.communicationWays.list()).rejects.toBeInstanceOf(
      SevdeskResponseValidationError
    );
    await expect(contacts.customFields.list()).rejects.toBeInstanceOf(
      SevdeskResponseValidationError
    );
    await expect(contacts.getTabCounts(4)).rejects.toBeInstanceOf(SevdeskResponseValidationError);
  });
});

describe("contact field definitions", () => {
  it("reads email placeholders, pages settings and normalizes single settings and reference counts", async () => {
    const group = { key: "Contact", value: [{ key: "TEAM", value: "[%TEAM%]" }] };
    const { contacts, calls } = fixture(
      { objects: [group] },
      { objects: [setting], total: 1 },
      { objects: [setting] },
      { objects: 0 }
    );
    const { customFields } = contacts;
    const placeholders = await customFields.listPlaceholders({
      objectName: "Email",
      subObjectName: "Invoice"
    });
    expect(placeholders.data[0]).toEqual(group);
    expect(placeholders.pagination.returned).toBe(1);
    const settings = await customFields.settings.list({ limit: 5 });
    expect(settings.data).toEqual([setting]);
    expect(settings.pagination.total).toBe(1);
    const single = await customFields.settings.get("6");
    expect(single.data).toEqual(setting);
    expect(single.objects).toEqual([setting]);
    expect((await customFields.settings.getReferenceCount(6)).data).toBe(0);
    expect(calls).toEqual([
      "get /Textparser/fetchDictionaryEntriesByType?objectName=Email&subObjectName=Invoice",
      "get /ContactCustomFieldSetting?limit=5",
      "get /ContactCustomFieldSetting/6",
      "get /ContactCustomFieldSetting/6/getReferenceCount"
    ]);
  });

  it("creates, patches and explicitly deletes a field definition", async () => {
    const { contacts, calls, writes } = fixture(
      { objects: [setting] },
      { objects: { ...setting, description: "Group" } },
      { objects: [] }
    );
    const { settings } = contacts.customFields;
    const created = await settings.create({ name: "Team" });
    expect(created.data).toEqual(setting);
    expect(created.raw.data.objects).toEqual([setting]);
    const updated = await settings.update(6, { description: "Group" });
    expect(updated.data.description).toBe("Group");
    const receipt = await settings.delete(6, { confirm: true });
    expect(receipt).toMatchObject({ performed: true, operationId: "deleteContactFieldSetting" });
    expect(writes).toEqual([
      { objectName: "ContactCustomFieldSetting", name: "Team" },
      { description: "Group" },
      undefined
    ]);
    expect(calls).toEqual([
      "post /ContactCustomFieldSetting",
      "put /ContactCustomFieldSetting/6",
      "delete /ContactCustomFieldSetting/6"
    ]);
  });

  it("accepts a single object or a one-item array after every field write", async () => {
    const field = {
      id: "9", objectName: "ContactCustomField", contact: refs.contact(4), value: "North"
    };
    for (const wrap of [(value: unknown) => value, (value: unknown) => [value]]) {
      const { contacts, calls } = fixture(
        { objects: wrap(setting) },
        { objects: wrap(setting) },
        { objects: wrap(field) },
        { objects: [field] },
        { objects: wrap(field) }
      );
      const { customFields } = contacts;
      const created = await customFields.settings.create({ name: "Team" });
      expect(created.data).toEqual(setting);
      expect(created.objects).toEqual(wrap(setting));
      expect((await customFields.settings.update(6, { name: "Team" })).data).toEqual(setting);
      const added = await customFields.create(4, {
        setting: refs.contactCustomFieldSetting(6), value: "North"
      });
      expect(added.data).toEqual(field);
      const updated = await customFields.update(4, 9, { value: "North" });
      expect(updated.data.customField).toEqual(field);
      expect(calls).toHaveLength(5);
    }
    for (const objects of [null, [], [setting, setting], "6"]) {
      const { contacts } = fixture({ objects }, { objects });
      await expect(contacts.customFields.settings.create({ name: "Team" })).rejects.toBeInstanceOf(
        SevdeskResponseValidationError
      );
      await expect(contacts.customFields.settings.update(6, { name: "Team" })).rejects
        .toBeInstanceOf(SevdeskResponseValidationError);
    }
  });

  it("rejects incomplete or ambiguous inputs and mismatching setting responses", async () => {
    const { contacts, calls } = fixture({ objects: [setting] }, { objects: [setting, setting] });
    const { settings } = contacts.customFields;
    await expect(
      contacts.customFields.listPlaceholders({ objectName: "Email" } as never)
    ).rejects.toBeInstanceOf(SevdeskConfigurationError);
    await expect(settings.create(null as never)).rejects.toBeInstanceOf(SevdeskConfigurationError);
    await expect(settings.update(6, {} as never)).rejects.toBeInstanceOf(SevdeskConfigurationError);
    await expect(settings.delete(6, {} as never)).rejects.toBeInstanceOf(SevdeskConfigurationError);
    expect(calls).toHaveLength(0);
    await expect(settings.get(7)).rejects.toBeInstanceOf(SevdeskResponseValidationError);
    await expect(settings.create({ name: "Team" })).rejects.toBeInstanceOf(
      SevdeskResponseValidationError
    );
  });

  it("does not retry after an ambiguous delete", async () => {
    const { contacts, calls } = fixture(500);
    await expect(
      contacts.customFields.settings.delete(6, { confirm: true }, unsafe)
    ).rejects.toBeInstanceOf(SevdeskServerError);
    expect(calls).toHaveLength(1);
  });
});

describe("accounting contacts", () => {
  it("uses the documented contact filter and sends only the selected account fields", async () => {
    const { contacts, calls, writes, configs } = fixture(
      { objects: [account], total: 1 },
      { objects: account },
      { objects: [account] },
      { objects: { ...account, creditorNumber: "70001" } },
      { objects: [account] },
      { objects: [] }
    );
    const { accounting } = contacts;
    const list = await accounting.list({ contact: refs.contact(4), countAll: true });
    expect(list.data).toEqual([account]);
    expect(list.pagination.total).toBe(1);
    const created = await accounting.create(4, { debitorNumber: 10001 });
    expect(created.data).toEqual(account);
    expect(created.json.objects).toEqual(account);
    const updated = await accounting.update("4", "8", { creditorNumber: 70001 }, unsafe);
    expect(updated.data.before).toEqual(account);
    expect(updated.data.accounting.creditorNumber).toBe("70001");
    expect(updated.steps.map((step) => step.operationId)).toEqual([
      "getAccountingContactById",
      "updateAccountingContact"
    ]);
    expect(updated.raw[0]?.data).toEqual({ objects: [account] });
    expect(configs.slice(2, 4).map((config) => config.timeout)).toEqual([2145, 2145]);
    const removed = await accounting.remove(4, 8, { confirm: true });
    expect(removed.data.removed).toEqual(account);
    expect(removed.data.receipt).toMatchObject({
      performed: true,
      operationId: "deleteAccountingContact"
    });
    expect(writes).toEqual([
      { contact: { id: 4, objectName: "Contact" }, debitorNumber: 10001 },
      { creditorNumber: 70001 },
      undefined
    ]);
    expect(calls).toEqual([
      "get /AccountingContact?countAll=true&contact[id]=4&contact[objectName]=Contact",
      "post /AccountingContact",
      "get /AccountingContact/8",
      "put /AccountingContact/8",
      "get /AccountingContact/8",
      "delete /AccountingContact/8"
    ]);
  });

  it("requires confirmed ownership and validates the account ID and object before writing", async () => {
    const { contacts, writes, calls } = fixture(
      { objects: [account] },
      { objects: [{ ...account, objectName: "Contact" }] },
      { objects: [account] }
    );
    const { accounting } = contacts;
    await expect(accounting.remove(4, 8, {} as never)).rejects.toBeInstanceOf(
      SevdeskConfigurationError
    );
    await expect(accounting.update(4, 8, { debitorNumber: 1.1 })).rejects.toBeInstanceOf(
      SevdeskConfigurationError
    );
    expect(calls).toHaveLength(0);
    await expect(accounting.remove(5, 8, { confirm: true })).rejects.toBeInstanceOf(
      SevdeskContactChildOwnershipError
    );
    await expect(accounting.update(4, 8, { debitorNumber: null })).rejects.toBeInstanceOf(
      SevdeskResponseValidationError
    );
    await expect(accounting.remove(4, 9, { confirm: true })).rejects.toBeInstanceOf(
      SevdeskResponseValidationError
    );
    expect(writes).toHaveLength(0);
  });

  it("reports partial evidence and never replays an uncertain account change", async () => {
    const { contacts, writes } = fixture({ objects: [account] }, 500);
    await expect(
      contacts.accounting.update(4, 8, { debitorNumber: null }, unsafe)
    ).rejects.toMatchObject({
      failedOperationId: "updateAccountingContact",
      completedSteps: [{ operationId: "getAccountingContactById" }],
      partial: { before: account },
      retrySafe: false
    });
    expect(writes).toEqual([{ debitorNumber: null }]);
  });

  it("retains the verified account on an ambiguous removal without retry", async () => {
    const { contacts, writes } = fixture({ objects: [account] }, 500);
    await expect(contacts.accounting.remove(4, 8, { confirm: true }, unsafe)).rejects.toMatchObject(
      {
        failedOperationId: "deleteAccountingContact",
        completedSteps: [{ operationId: "getAccountingContactById" }],
        partial: { removed: account },
        retrySafe: false
      }
    );
    expect(writes).toHaveLength(1);
  });

  it("retains the write response if the updated identity is invalid", async () => {
    const { contacts, writes } = fixture(
      { objects: [account] },
      { objects: { ...account, id: "9" } }
    );
    await expect(contacts.accounting.update(4, 8, { debitorNumber: 10002 })).rejects.toMatchObject({
      completedSteps: [
        { operationId: "getAccountingContactById" },
        { operationId: "updateAccountingContact" }
      ],
      partial: { before: account },
      compensation: []
    });
    expect(writes).toHaveLength(1);
  });
});
