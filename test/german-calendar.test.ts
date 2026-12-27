import axios from "axios";
import { describe, expect, it } from "vitest";
import {
  createSevdeskClient,
  formatSequenceNumber,
  formatSevdeskDate,
  SevdeskConfigurationError
} from "../src/index.js";
import { adapter, jsonResponse } from "./helpers.js";

function reminderClient(source: object, lastDunning?: object) {
  const calls: string[] = [];
  const invoice = {
    id: "42", objectName: "Invoice", status: "200", sumGross: "119", paidAmount: null, ...source
  };
  const client = createSevdeskClient({
    apiToken: "test-token",
    axiosInstance: axios.create({
      adapter: adapter((config) => {
        calls.push(`${config.method} ${config.url}`);
        if (config.url === "/Invoice/42") return jsonResponse(config, { objects: [invoice] });
        if (config.url === "/Invoice/42/getLastDunning") {
          return jsonResponse(config, { objects: lastDunning ?? null });
        }
        return jsonResponse(config, {
          objects: { ...invoice, id: "43", invoiceType: "MA", status: "100" }
        });
      })
    })
  });
  return { client, calls };
}

describe("reminder due dates in German calendar days", () => {
  it.each([
    ["winter time", "2026-12-14T00:00:00+01:00", 7, "2026-12-21", "2026-12-21T22:59:59Z"],
    ["summer time", "2026-07-14T00:00:00+02:00", 7, "2026-07-21", "2026-07-21T21:59:59Z"],
    ["the change to summer time", "2026-03-20T00:00:00+01:00", 14, "2026-04-03", "2026-04-03T21:59:59Z"],
    ["the change to winter time", "2026-10-20T00:00:00+02:00", 14, "2026-11-03", "2026-11-03T22:59:59Z"],
    ["the last day before summer time", "2026-03-22T00:00:00+01:00", 7, "2026-03-29", "2026-03-29T21:59:59Z"],
    ["the longest day", "2026-10-18T00:00:00+02:00", 7, "2026-10-25", "2026-10-25T22:59:59Z"],
    ["the turn of the year", "2026-12-25T00:00:00+01:00", 7, "2027-01-01", "2027-01-01T22:59:59Z"],
    ["immediate payment", "2026-12-14T00:00:00+01:00", 0, "2026-12-14", "2026-12-14T22:59:59Z"],
    ["an invoice with a time", "2026-12-14T23:30:00+01:00", 7, "2026-12-21", "2026-12-21T22:59:59Z"],
    ["a UTC timestamp", "2026-12-13T23:00:00.000Z", 7, "2026-12-21", "2026-12-21T22:59:59Z"],
    ["Unix seconds", 1797202800, 7, "2026-12-21", "2026-12-21T22:59:59Z"],
    ["a plain date", "2026-12-14", 7, "2026-12-21", "2026-12-21T22:59:59Z"],
    ["a German date", "14.12.2026", 7, "2026-12-21", "2026-12-21T22:59:59Z"]
  ])("is not overdue before the day after for %s", async (_label, invoiceDate, days, due, lastSecond) => {
    const { client, calls } = reminderClient({ invoiceDate, timeToPay: String(days) });
    const onTime = new Date(lastSecond);
    const late = new Date(onTime.getTime() + 1_000);

    const waiting = (await client.reminders.checkEligibility(42, { asOf: onTime })).data;
    expect(waiting).toMatchObject({ eligible: false, reason: "NOT_OVERDUE" });
    expect(waiting.dueAt?.toISOString()).toBe(`${due}T00:00:00.000Z`);
    expect(waiting.checkedAt.toISOString()).toBe(`${due}T00:00:00.000Z`);
    await expect(client.reminders.create({ invoiceId: 42, asOf: onTime })).rejects.toMatchObject({
      reason: "NOT_OVERDUE",
      dueAt: waiting.dueAt
    });
    expect(calls.some((call) => call.startsWith("post"))).toBe(false);

    const overdue = (await client.reminders.checkEligibility(42, { asOf: late })).data;
    expect(overdue).toMatchObject({ eligible: true, overdueByDays: 1, dueAt: waiting.dueAt });
    const created = await client.reminders.create({ invoiceId: 42, asOf: late });
    expect(created.data.eligibility).toEqual(overdue);
    const repeated = await client.reminders.checkEligibility(42, { asOf: overdue.checkedAt });
    expect(repeated.data).toEqual(overdue);
  });

  it("reads the deadline of the last reminder as a German day", async () => {
    const { client } = reminderClient(
      { invoiceDate: "2026-11-02T00:00:00+01:00", timeToPay: "7" },
      { id: "41", objectName: "Invoice", invoiceType: "MA", status: "200", reminderDeadline: "2026-12-20T00:00:00+01:00" }
    );
    const at = (asOf: string) => client.reminders.checkEligibility(42, { asOf: new Date(asOf) });
    expect((await at("2026-12-20T22:59:59Z")).data).toMatchObject({ reason: "NOT_OVERDUE" });
    expect((await at("2026-12-20T23:00:00Z")).data).toMatchObject({ eligible: true, overdueByDays: 1 });
  });
});

describe("German calendar days in helpers", () => {
  it.each([
    ["2026-12-13T23:00:00Z", "14.12.2026", "2026-12"],
    ["2026-12-14T22:59:59Z", "14.12.2026", "2026-12"],
    ["2026-07-13T22:00:00Z", "14.07.2026", "2026-07"],
    ["2026-07-14T21:59:59Z", "14.07.2026", "2026-07"],
    ["2026-12-31T22:59:59Z", "31.12.2026", "2026-12"],
    ["2026-12-31T23:00:00Z", "01.01.2027", "2027-01"]
  ])("formats %s as %s", async (instant, formatted, month) => {
    const date = new Date(instant);
    expect(formatSevdeskDate(date)).toBe(formatted);
    expect(formatSevdeskDate(date.getTime() / 1_000)).toBe(formatted);
    expect(formatSequenceNumber("%YYYY-%MM", 1, date)).toBe(month);
    const queries: unknown[] = [];
    const client = createSevdeskClient({
      apiToken: "test-token",
      axiosInstance: axios.create({
        adapter: adapter((config) => {
          queries.push(config.params);
          return jsonResponse(config, { objects: "0" });
        })
      })
    });
    await client.checkAccounts.balanceAt(1, date);
    expect(queries).toEqual([{ date: formatted }]);
  });
  it("rejects an invalid sequence date", () => {
    expect(() => formatSequenceNumber("%YYYY", 1, new Date(Number.NaN))).toThrow(
      SevdeskConfigurationError
    );
  });
});
