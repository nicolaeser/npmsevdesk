import axios, { type InternalAxiosRequestConfig } from "axios";
import { describe, expect, it } from "vitest";
import {
  buildCreditNotePayload,
  createSevdeskClient,
  CreditNoteBookingCategory,
  refs,
  SevdeskConfigurationError,
  SevdeskServerError,
  SevdeskValidationError,
  taxes
} from "../src/index.js";
import { adapter, jsonResponse, requestJson, responseError } from "./helpers.js";

const deliveryDateUntil = Date.parse("2026-12-06T12:00:00Z") / 1_000;
const creditNote = {
  creditNoteDate: "2026-12-14",
  contact: refs.contact(1),
  contactPerson: refs.sevUser(2),
  currency: "EUR",
  bookingCategory: CreditNoteBookingCategory.UNDERACHIEVEMENT,
  tax: taxes.manual.sales({ bookkeepingSystem: "2.0", taxRule: 1 })
} as const;
const positions = [{ name: "Example", quantity: 1, price: 1, taxRate: 19, unity: refs.unity(1) }] as const;
const corrected = {
  creditNote: {
    ...creditNote,
    refSrcInvoice: refs.invoice(77),
    deliveryDate: "2026-11-07",
    deliveryDateUntil
  },
  positions
} as const;

function fixture(reply: (config: InternalAxiosRequestConfig) => unknown) {
  const calls: InternalAxiosRequestConfig[] = [];
  const client = createSevdeskClient({
    apiToken: "test-token",
    retries: { attempts: 2, baseDelayMs: 0 },
    axiosInstance: axios.create({
      adapter: adapter((config) => {
        calls.push(config);
        return jsonResponse(config, reply(config), 201);
      })
    })
  });
  return { client, calls };
}

describe("credit note for an invoice with a delivery period", () => {
  it("sends the invoice reference and both delivery dates", async () => {
    const saved = {
      id: "8",
      objectName: "CreditNote",
      status: "100",
      creditNoteNumber: null,
      bookingCategory: "UNDERACHIEVEMENT",
      refSrcInvoice: { id: "77", objectName: "Invoice" },
      deliveryDate: "2026-11-07T00:00:00+01:00",
      deliveryDateUntil: "2026-12-06T13:00:00+01:00",
      taxRule: { id: "1", objectName: "TaxRule" },
      sumNet: "1",
      sumTax: "0.19",
      sumGross: "1.19"
    };
    const { client, calls } = fixture(() => ({ objects: { creditNote: saved, creditNotePos: [] } }));
    const created = await client.creditNotes.create(corrected, { retry: false });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: "post", url: "/CreditNote/Factory/saveCreditNote" });
    expect(requestJson(calls[0]!)).toMatchObject({
      creditNote: {
        bookingCategory: "UNDERACHIEVEMENT",
        refSrcInvoice: { id: 77, objectName: "Invoice" },
        deliveryDate: "2026-11-07",
        deliveryDateUntil,
        taxRule: { id: 1, objectName: "TaxRule" }
      }
    });
    expect(created.data.creditNote).toMatchObject({
      id: "8",
      status: "DRAFT",
      refSrcInvoice: { id: "77", objectName: "Invoice" },
      deliveryDateUntil: "2026-12-06T13:00:00+01:00",
      sumGross: "1.19"
    });
  });

  it("keeps the number form and passes delivery dates through unchanged", () => {
    const legacy = buildCreditNotePayload({
      creditNote: { ...creditNote, refSrcInvoice: 77 },
      positions
    });
    expect(legacy.creditNote.refSrcInvoice).toBe(77);
    expect(legacy.creditNote).not.toHaveProperty("deliveryDate");
    expect(legacy.creditNote).not.toHaveProperty("deliveryDateUntil");
    for (const value of ["2026-12-06", "06.12.2026", "2026-12-06T13:00:00+01:00", deliveryDateUntil, null]) {
      const payload = buildCreditNotePayload({
        creditNote: {
          ...creditNote,
          refSrcInvoice: refs.invoice(77),
          deliveryDate: value,
          deliveryDateUntil: value
        },
        positions
      });
      expect(payload.creditNote).toMatchObject({ deliveryDate: value, deliveryDateUntil: value });
    }
  });

  it("rejects a wrong source before any request", async () => {
    const { client, calls } = fixture(() => ({}));
    for (const refSrcInvoice of [refs.order(77), { id: 0, objectName: "Invoice" }, null]) {
      await expect(
        client.creditNotes.create({
          ...corrected,
          creditNote: { ...corrected.creditNote, refSrcInvoice }
        } as never)
      ).rejects.toBeInstanceOf(SevdeskConfigurationError);
    }
    await expect(
      client.creditNotes.create({
        ...corrected,
        creditNote: { ...corrected.creditNote, bookingCategory: "PROVISION" }
      } as never)
    ).rejects.toBeInstanceOf(SevdeskConfigurationError);
    expect(calls).toHaveLength(0);
  });

  it("does not repeat a failed save", async () => {
    for (const [status, expected] of [[422, SevdeskValidationError], [503, SevdeskServerError]] as const) {
      const { client, calls } = fixture((config) => {
        throw responseError(config, status, {
          error: { code: 462, message: "The deliveryDateUntil must be set" },
          objects: null
        });
      });
      await expect(client.creditNotes.create(corrected)).rejects.toBeInstanceOf(expected);
      expect(calls).toHaveLength(1);
    }
  });
});
