import axios, { type InternalAxiosRequestConfig } from "axios";
import { describe, expect, it } from "vitest";
import {
  buildInvoicePayload,
  createSevdeskClient,
  refs,
  SevdeskConfigurationError,
  taxes,
  type SevdeskClient
} from "../src/index.js";
import { adapter, jsonResponse, requestJson } from "./helpers.js";

const address = {
  addressName: "Example GmbH",
  addressStreet: "Example Street 1",
  addressZip: "01067",
  addressCity: "Dresden"
};

function fixture() {
  const calls: InternalAxiosRequestConfig[] = [];
  let draft: Record<string, unknown> = {
    id: "42", objectName: "Invoice", status: "100", invoiceType: "RE", addressCity: null
  };
  const client = createSevdeskClient({
    apiToken: "test-token",
    axiosInstance: axios.create({
      adapter: adapter((config) => {
        calls.push(config);
        if (config.method === "put") draft = { ...draft, ...(requestJson(config) as object) };
        return jsonResponse(config, { objects: [draft] });
      })
    })
  });
  const writes = () => calls.filter(({ method }) => method === "put").map(requestJson);
  return { client, calls, writes };
}

describe("structured invoice addresses", () => {
  const invoice = {
    invoiceDate: "2026-12-14",
    contact: refs.contact(1),
    contactPerson: refs.sevUser(2),
    currency: "EUR",
    propertyIsEInvoice: true,
    paymentMethod: refs.paymentMethod(3),
    tax: taxes.manual.sales({ bookkeepingSystem: "2.0", taxRule: 1 })
  } as const;
  const positions = [{ quantity: 1, price: 1, taxRate: 19, unity: refs.unity(1) }] as const;

  it("sends the address fields with a new invoice", () => {
    const payload = buildInvoicePayload({ invoice: { ...invoice, ...address }, positions });
    expect(payload.invoice).toMatchObject({
      ...address,
      propertyIsEInvoice: true,
      paymentMethod: { id: 3, objectName: "PaymentMethod" }
    });
    expect(buildInvoicePayload({ invoice, positions }).invoice).not.toHaveProperty("addressCity");
    expect(() =>
      buildInvoicePayload({ invoice: { ...invoice, addressZip: 1067 as never }, positions })
    ).toThrow("Invoice addressZip must be a string or null.");
  });

  it("sends and returns the address fields and payment method of a draft", async () => {
    const { client, writes } = fixture();
    const updated = await client.invoices.update(42, {
      ...address,
      paymentMethod: refs.paymentMethod(3)
    });
    expect(updated.data.invoice).toMatchObject(address);
    await client.invoices.update(42, { addressName: null });
    expect(writes()).toEqual([
      { ...address, paymentMethod: { id: 3, objectName: "PaymentMethod" } },
      { addressName: null }
    ]);
    await expect(
      client.invoices.update(42, { addressZip: 1067 as never })
    ).rejects.toBeInstanceOf(SevdeskConfigurationError);
    expect(writes()).toHaveLength(2);
  });
});

describe("unknown update fields", () => {
  const extra = { header: "x", addresStreet: "Typo 1", foo: 1 } as never;
  it.each([
    ["Invoice update", (c: SevdeskClient) => c.invoices.update(1, extra)],
    ["Credit-note update", (c: SevdeskClient) => c.creditNotes.update(1, extra)],
    ["Order update", (c: SevdeskClient) => c.orders.update(1, extra)],
    ["Voucher update", (c: SevdeskClient) => c.vouchers.update(1, extra)],
    ["Invoice position update", (c: SevdeskClient) => c.invoices.updatePosition(1, extra)],
    ["Order position update", (c: SevdeskClient) => c.orderPositions.update(1, extra)],
    ["Transaction update", (c: SevdeskClient) => c.transactions.update(1, extra)],
    ["Text template update", (c: SevdeskClient) => c.textTemplates.update(1, extra)],
    ["Tag update", (c: SevdeskClient) => c.tags.update(1, extra)],
    ["Cost centre update", (c: SevdeskClient) => c.costCentres.update(1, extra)],
    ["Contact field setting update", (c: SevdeskClient) =>
      c.contacts.customFields.settings.update(1, extra)],
    ["Contact custom field update", (c: SevdeskClient) =>
      c.contacts.customFields.update(1, 2, extra)]
  ])("rejects them before any request in %s", async (label, update) => {
    const { client, calls } = fixture();
    const failure = await Promise.resolve()
      .then((): Promise<unknown> => update(client))
      .then(() => undefined, (error: unknown) => error);
    expect(failure).toBeInstanceOf(SevdeskConfigurationError);
    expect((failure as Error).message).toMatch(
      new RegExp(`^${label} contains unsupported fields: .*addresStreet, foo\\.$`)
    );
    expect(calls).toHaveLength(0);
  });

  it("ignores unknown fields that are undefined and names a single one", async () => {
    const { client, writes } = fixture();
    await client.invoices.update(42, { header: "After", foo: undefined } as never);
    expect(writes()).toEqual([{ header: "After" }]);
    await expect(client.invoices.update(42, { addresStreet: "x" } as never)).rejects.toThrow(
      "Invoice update contains unsupported field: addresStreet."
    );
    await expect(client.invoices.update(42, null as never)).rejects.toThrow(
      "Invoice update must be an object."
    );
  });
});
