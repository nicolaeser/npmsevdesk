import axios, { type InternalAxiosRequestConfig } from "axios";
import { describe, expect, it } from "vitest";
import {
  createSevdeskClient,
  CreditNoteBookingCategory,
  CreditNoteExpenseTaxRule,
  rawEnumCode,
  refs,
  resolveTaxSelection,
  SevdeskConfigurationError,
  taxes,
  type CreditNoteFactoryInput
} from "../src/index.js";
import { adapter, jsonResponse, requestJson } from "./helpers.js";

const base = {
  creditNoteDate: "2026-12-14",
  contact: refs.contact(1),
  contactPerson: refs.sevUser(2),
  currency: "EUR"
} as const;

function fixture() {
  const calls: InternalAxiosRequestConfig[] = [];
  const client = createSevdeskClient({
    apiToken: "test-token",
    axiosInstance: axios.create({
      adapter: adapter((config) => {
        calls.push(config);
        const { creditNote } = requestJson(config) as { creditNote: Record<string, unknown> };
        return jsonResponse(config, {
          objects: {
            creditNote: { ...creditNote, id: "7", objectName: "CreditNote" },
            creditNotePos: []
          }
        });
      })
    })
  });
  const create = (creditNote: object, taxRate?: number) =>
    client.creditNotes.create({
      creditNote: { ...base, ...creditNote },
      positions: [
        { quantity: 1, price: 100, unity: refs.unity(1), ...(taxRate === undefined ? {} : { taxRate }) }
      ]
    } as unknown as CreditNoteFactoryInput);
  return { calls, create };
}

const expense = (taxRule: number) =>
  taxes.manual.expense({ bookkeepingSystem: "2.0", taxRule: taxRule as 9 });
const sales = (taxRule: number) =>
  taxes.manual.sales({ bookkeepingSystem: "2.0", taxRule: taxRule as 1 });
const categories = [undefined, "PROVISION", "ROYALTY_ASSIGNED", "ROYALTY_UNASSIGNED"] as const;

describe.each(categories)("credit note with bookingCategory %s", (bookingCategory) => {
  const category = bookingCategory === undefined ? {} : { bookingCategory };

  it.each([
    [9, 0], [9, 7], [9, 19], [10, 0], [12, 0], [13, 0], [14, 0]
  ])("sends expense rule %d with %d percent", async (id, taxRate) => {
    const { calls, create } = fixture();
    const created = await create({ ...category, tax: expense(id) }, taxRate);
    expect(calls.map(({ url }) => url)).toEqual(["/CreditNote/Factory/saveCreditNote"]);
    expect(requestJson(calls[0]!)).toMatchObject({
      creditNote: {
        bookingCategory: bookingCategory ?? "PROVISION",
        taxRule: { id, objectName: "TaxRule" },
        taxRate
      },
      creditNotePosSave: [{ taxRate }]
    });
    expect(created.data.creditNote.semantic.taxRule).toMatchObject({ code: id, known: true });
  });

  it("rejects every other known rule before sending", async () => {
    const { calls, create } = fixture();
    for (const tax of [...[1, 2, 3, 4, 5, 11, 17].map(sales), ...[8, 16, 22].map(expense)]) {
      await expect(create({ ...category, tax }, 0)).rejects.toThrow(
        /requires expense tax rule 9, 10, 12, 13, 14; received \d+\. Use taxes\.manual\.expense/
      );
    }
    await expect(create({ ...category, tax: expense(12) }, 19)).rejects.toBeInstanceOf(
      SevdeskConfigurationError
    );
    await expect(
      create({ ...category, tax: resolveTaxSelection(taxes.revenue.domestic({ rate: 19 }), "2.0") })
    ).rejects.toThrow(/requires expense tax rule/);
    expect(calls).toHaveLength(0);
  });

  it("accepts resolved expense plans and unknown future rules", async () => {
    const { calls, create } = fixture();
    await create({
      ...category,
      tax: resolveTaxSelection(taxes.expense.deductible({ rate: 19 }), "2.0")
    });
    await create({
      ...category,
      tax: taxes.manual.expense({ bookkeepingSystem: "2.0", taxRule: rawEnumCode("TaxRule", 99) })
    }, 0);
    const sent = calls.map((call) => requestJson(call) as { creditNote: { taxRule: { id: number } } });
    expect(sent.map(({ creditNote }) => creditNote.taxRule.id)).toEqual([9, 99]);
  });

  it("keeps bookkeeping system 1.0 open for both directions", async () => {
    const { calls, create } = fixture();
    await create({
      ...category,
      tax: resolveTaxSelection(taxes.revenue.domestic({ rate: 19 }), "1.0")
    });
    await create({
      ...category,
      tax: resolveTaxSelection(taxes.expense.deductible({ rate: 19 }), "1.0")
    });
    await create({
      ...category,
      tax: taxes.manual.sales({ bookkeepingSystem: "1.0", taxType: "default" })
    }, 19);
    expect(calls).toHaveLength(3);
    expect(requestJson(calls[0]!)).toMatchObject({ creditNote: { taxType: "default" } });
  });
});

describe("credit note that corrects an invoice", () => {
  const source = {
    bookingCategory: CreditNoteBookingCategory.UNDERACHIEVEMENT,
    refSrcInvoice: 77
  };
  it("keeps the sales tax rule of the invoice and rejects expense rules", async () => {
    const { calls, create } = fixture();
    await create({ ...source, tax: sales(1) }, 19);
    expect(requestJson(calls[0]!)).toMatchObject({
      creditNote: { bookingCategory: "UNDERACHIEVEMENT", refSrcInvoice: 77, taxRule: { id: 1 } }
    });
    for (const rule of Object.values(CreditNoteExpenseTaxRule)) {
      await expect(create({ ...source, tax: expense(rule) }, 0)).rejects.toThrow(
        `Tax rule ${rule} is not a revenue rule.`
      );
    }
    expect(calls).toHaveLength(1);
  });
});
