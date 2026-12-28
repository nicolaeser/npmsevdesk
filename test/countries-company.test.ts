import axios, { type InternalAxiosRequestConfig } from "axios";
import { describe, expect, it } from "vitest";
import {
  createSevdeskClient,
  fetchAll,
  refs,
  SevdeskConfigurationError,
  SevdeskLookupAmbiguityError,
  SevdeskLookupNotFoundError,
  SevdeskNotFoundError,
  SevdeskResponseValidationError
} from "../src/index.js";
import { operationCatalog } from "../src/raw.js";
import { adapter, jsonResponse, responseError } from "./helpers.js";

function fixture(reply: (config: InternalAxiosRequestConfig, call: number) => unknown) {
  const calls: InternalAxiosRequestConfig[] = [];
  const client = createSevdeskClient({
    apiToken: "test-token",
    retries: { attempts: 1, baseDelayMs: 0 },
    axiosInstance: axios.create({
      adapter: adapter((config) => jsonResponse(config, reply(config, calls.push(config))))
    })
  });
  return { client, calls };
}

const country = (id: string, code: string, nameEn: string | null, name = nameEn) => ({
  id,
  objectName: "StaticCountry",
  additionalInformation: null,
  code,
  name,
  nameEn,
  translationCode: `COUNTRY_${code.toUpperCase()}`,
  locale: "en_US",
  priority: null
});

const countries = [
  country("4", "af", "Afghanistan"),
  country("67", "ae", "Dubai"),
  country("1", "de", "Germany", "Deutschland"),
  country("74", "gb", "England"),
  country("44", "ae", "United Arab Emirates", "Vereinigte Arabische Emirate"),
  country("9", "gb", "Great Britain", "Großbritannien"),
  country("1337", "unknown", null, "Unbekannt"),
  country("16", "gr", "Greece", "Griechenland"),
  country("77", "gb", "United Kingdom", "Vereinigtes Königreich")
];
const listed = (objects: readonly unknown[]) => () => ({ total: objects.length, objects });

describe("countries", () => {
  it("maps every ID to its code and each code to the country itself", async () => {
    const { client, calls } = fixture(listed(countries));
    const table = await client.countries.getTable();
    expect(calls.map((call) => [call.method, axios.getUri(call)])).toEqual([
      ["get", "https://my.sevdesk.de/api/v1/StaticCountry?limit=1000&offset=0&countAll=true"]
    ]);
    expect(table.data).toEqual({
      codeById: {
        4: "AF", 67: "AE", 1: "DE", 74: "GB", 44: "AE", 9: "GB", 16: "GR", 77: "GB"
      },
      idByCode: { AF: "4", AE: "44", DE: "1", GB: "77", GR: "16" },
      ambiguousCodes: []
    });
    expect(JSON.parse(JSON.stringify(table.data))).toEqual(table.data);
    expect(table.json).toEqual([{ total: countries.length, objects: countries }]);
    expect(table.pages[0]?.objects).toEqual(countries);
  });

  it.each([
    ["no row carries the English name", countries.filter(({ id }) => id !== "77")],
    ["two rows carry the English name", [...countries, country("99", "gb", "United Kingdom")]],
    ["one of the rows has no usable ID", [...countries, country("x", "gb", "Scotland")]],
    ["the only row has no usable ID", [
      ...countries.filter(({ code }) => code !== "gb"),
      { ...country("5", "gb", "United Kingdom"), objectName: "Other" }
    ]]
  ])("refuses only the unclear country when %s", async (_, rows) => {
    const { client } = fixture(listed(rows));
    const { data } = await client.countries.getTable();
    expect(data.ambiguousCodes).toEqual(["GB"]);
    expect(data.idByCode).toEqual({ AF: "4", AE: "44", DE: "1", GR: "16" });
    await expect(client.countries.getByCode("GB")).rejects.toBeInstanceOf(
      SevdeskLookupAmbiguityError
    );
    expect((await client.countries.getByCode("DE")).data.id).toBe("1");
  });

  it("returns one country by code without guessing", async () => {
    const { client, calls } = fixture(listed(countries));
    const found = await client.countries.getByCode(" gb ");
    expect(found.data).toEqual({ ...countries.at(-1), code: "GB" });
    expect(refs.country(Number(found.data.id))).toEqual({ id: 77, objectName: "StaticCountry" });
    expect((await client.countries.getByCode("EL")).data.id).toBe("16");
    await expect(client.countries.getByCode("FR")).rejects.toMatchObject({
      constructor: SevdeskLookupNotFoundError,
      criteria: { code: "FR" }
    });
    expect(calls).toHaveLength(3);
    for (const code of ["unknown", "", "D"]) {
      await expect(client.countries.getByCode(code)).rejects.toBeInstanceOf(
        SevdeskConfigurationError
      );
    }
    expect(calls).toHaveLength(3);
  });

  it("reads further pages when the server caps the page size", async () => {
    const { client, calls } = fixture((config) => ({
      total: countries.length,
      objects: countries.slice(Number(config.params.offset), Number(config.params.offset) + 5)
    }));
    const { data, pages } = await client.countries.getTable({ timeoutMs: 4_321 });
    expect(calls.map(({ params, timeout }) => [params.offset, timeout])).toEqual([
      [0, 4_321],
      [5, 4_321]
    ]);
    expect(pages).toHaveLength(2);
    expect(data.idByCode).toMatchObject({ GB: "77", AE: "44" });
  });

  it("fails on an incomplete or unusable list", async () => {
    const short = fixture((_, call) => ({ total: 9, objects: call === 1 ? countries.slice(0, 3) : [] }));
    await expect(short.client.countries.getTable()).rejects.toBeInstanceOf(RangeError);
    for (const json of [
      { total: 0, objects: [] },
      { objects: null },
      { total: 1, objects: [country("1337", "unknown", null)] }
    ]) {
      await expect(fixture(() => json).client.countries.getTable()).rejects.toBeInstanceOf(
        SevdeskResponseValidationError
      );
    }
  });

  it("lists every row and reports a missing ISO code as null", async () => {
    const { client, calls } = fixture(listed(countries));
    const page = await client.countries.list({ limit: 100, countAll: true });
    expect(calls[0]?.params).toEqual({ limit: 100, countAll: true });
    expect(page.pagination.total).toBe(countries.length);
    expect(page.data.map(({ id, code }) => [id, code])).toContainEqual(["1337", null]);
    expect(page.data).toHaveLength(countries.length);
    expect(page.objects).toEqual(countries);
  });

  it("leaves the strict country lookup unchanged", async () => {
    const { client } = fixture(listed(countries));
    await expect(client.lookup.country({ code: "DE" })).rejects.toBeInstanceOf(
      SevdeskConfigurationError
    );
    const strict = fixture(listed(countries.filter(({ code }) => code !== "unknown")));
    await expect(strict.client.lookup.country({ code: "GB" })).rejects.toBeInstanceOf(
      SevdeskLookupAmbiguityError
    );
  });
});

describe("payment methods", () => {
  const method = (id: string, name: string, electronicInvoiceId: string) => ({
    id,
    objectName: "PaymentMethod",
    additionalInformation: null,
    create: "2026-01-02T03:04:05+01:00",
    update: "2026-01-02T03:04:05+01:00",
    name,
    text: "Example text",
    electronicInvoiceId,
    translationCode: "PAYMENT_METHOD_EXAMPLE"
  });
  const methods = [method("11", "Bank transfer", "58"), method("12", "Cash", "10")];

  it("lists IDs and names, with or without a total", async () => {
    const { client, calls } = fixture((config) =>
      config.params.countAll ? { total: 2, objects: methods } : { objects: methods }
    );
    const result = await client.paymentMethods.list();
    expect(calls[0]).toMatchObject({ method: "get", url: "/PaymentMethod" });
    expect(result.data).toEqual(methods);
    expect(result.json).toEqual({ objects: methods });
    expect(refs.paymentMethod(Number(result.data[0]?.id))).toEqual({
      id: 11,
      objectName: "PaymentMethod"
    });
    const all = await fetchAll((page) => client.paymentMethods.list(page));
    expect(all.items.map(({ name }) => name)).toEqual(["Bank transfer", "Cash"]);
  });

  it.each([
    { objects: null },
    { error: { message: "failed" }, objects: null },
    { objects: [{ ...methods[0], id: null }] },
    { objects: [{ ...methods[0], objectName: "Unity" }] }
  ])("rejects an unusable list", async (json) => {
    await expect(fixture(() => json).client.paymentMethods.list()).rejects.toBeInstanceOf(
      SevdeskResponseValidationError
    );
  });
});

describe("company", () => {
  const company = {
    id: "4711",
    objectName: "SevClient",
    additionalInformation: null,
    name: "Example GmbH",
    type: "TRIAL",
    vatNumber: null,
    smallSettlement: "0",
    showNet: "1",
    printDeliveryDate: "1",
    invoiceTimeToPay: "14",
    chartOfAccounts: "skr04",
    addressCountry: { id: "1", objectName: "StaticCountry" }
  };

  it.each([
    ["a list with one row", [company]],
    ["a single object", company]
  ])("reads the company of the token from %s", async (_, objects) => {
    const { client, calls } = fixture(() => ({ objects }));
    const result = await client.company.get({ timeoutMs: 5_000 });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: "get", url: "/SevClient", timeout: 5_000 });
    expect(axios.getUri(calls[0]!)).toBe("https://my.sevdesk.de/api/v1/SevClient");
    expect(result.data).toEqual({
      ...company,
      smallSettlement: false,
      showNet: true,
      printDeliveryDate: true
    });
    expect(result.json).toEqual({ objects });
  });

  it("omits flags sevdesk does not send in a known form", async () => {
    const { client } = fixture(() => ({ objects: [{ ...company, smallSettlement: null, showNet: "x" }] }));
    const { data } = await client.company.get();
    expect(data).not.toHaveProperty("smallSettlement");
    expect(data).not.toHaveProperty("showNet");
  });

  it.each([
    { objects: [] },
    { objects: null },
    { objects: [company, { ...company, id: "4712" }] },
    { objects: [{ ...company, objectName: "SevUser" }] },
    { objects: [{ ...company, id: "" }] }
  ])("never picks a company from an unclear answer", async (json) => {
    await expect(fixture(() => json).client.company.get()).rejects.toBeInstanceOf(
      SevdeskResponseValidationError
    );
  });
});

describe("new reads in the catalog", () => {
  it.each([
    ["getStaticCountries", "/StaticCountry"],
    ["getPaymentMethods", "/PaymentMethod"],
    ["getSevClient", "/SevClient"]
  ] as const)("%s is a safe GET", (operationId, path) => {
    expect(operationCatalog[operationId]).toMatchObject({ method: "GET", path, retrySafe: true });
  });

  it("retries a read once and keeps API errors", async () => {
    const { client, calls } = fixture((config, call) => {
      if (call === 1) throw responseError(config, 503, {});
      throw responseError(config, 404, { error: { message: "not found" }, objects: null });
    });
    await expect(client.company.get()).rejects.toBeInstanceOf(SevdeskNotFoundError);
    expect(calls).toHaveLength(2);
  });
});
