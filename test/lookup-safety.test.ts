import axios from "axios";
import { describe, expect, it } from "vitest";
import { createSevdeskClient, SevdeskWorkflowError } from "../src/index.js";
import { adapter, jsonResponse } from "./helpers.js";

const workflows = [
  { name: "payments.book", resource: "CheckAccount", operation: "getCheckAccounts" },
  { name: "contacts.upsert", resource: "Contact", operation: "getContacts" }
] as const;

describe.each(workflows)("$name lookup safety", ({ name, resource, operation }) => {
  const match = {
    id: "1",
    objectName: resource,
    name: "Wanted",
    customerNumber: "T-1",
    status: "100"
  };
  const other = { ...match, id: "2", name: "Other", customerNumber: "T-2" };

  async function run(pages: readonly unknown[]) {
    const calls: string[] = [];
    const client = createSevdeskClient({
      apiToken: "test-token",
      axiosInstance: axios.create({
        adapter: adapter((config) => {
          calls.push(`${config.method} ${config.url}`);
          if (config.method === "put") return jsonResponse(config, { objects: match });
          if (config.url === "/Contact/1") return jsonResponse(config, { objects: [match] });
          if (calls.length > pages.length) throw new Error("Unexpected request");
          return jsonResponse(config, pages[calls.length - 1]);
        })
      })
    });
    try {
      if (name === "payments.book") {
        await client.payments.book(
          { kind: "invoice", id: 9, date: 1720000000 },
          { amount: 1, account: { name: "Wanted" } }
        );
      } else {
        await client.contacts.upsert({
          match: { customerNumber: "T-1" },
          create: { contact: { kind: "organisation", name: "Test", category: "customer" } },
          merge: { kind: "organisation", description: "Updated" }
        });
      }
      return { calls, error: undefined };
    } catch (error) {
      return { calls, error };
    } finally {
      client.dispose();
    }
  }

  async function expectBlocked(pages: readonly unknown[], completed = pages.length) {
    const { error, calls } = await run(pages);
    expect(calls).toEqual(pages.map(() => `get /${resource}`));
    expect(error).toBeInstanceOf(SevdeskWorkflowError);
    if (!(error instanceof SevdeskWorkflowError)) throw error;
    expect(error.failedOperationId).toBe(operation);
    expect(error.completedSteps.map((step) => step.json)).toEqual(pages.slice(0, completed));
    expect(JSON.stringify(error)).not.toContain("Wanted");
    expect(JSON.stringify(error)).not.toContain("test-token");
  }

  it.each([false, null, "", " ", [], "1e0", "0x1", "1.5", -1, 0.5, 2 ** 53])(
    "blocks writes on a malformed total of %j",
    async (total) => {
      await expectBlocked([{ objects: [match], total }], 0);
    }
  );

  it("blocks writes when the reported total contradicts the records", async () => {
    await expectBlocked([{ objects: [match], total: "0" }]);
    await expectBlocked([{ objects: [match] }, { objects: [], total: 0 }]);
    await expectBlocked([{ objects: [match, other], total: 1 }]);
    await expectBlocked([{ objects: [match], total: 3 }, { objects: [other], total: "2" }]);
    await expectBlocked([{ objects: [match], total: 2 }, { objects: [other], total: 3 }]);
    await expectBlocked([{ objects: [other], total: 2 }, { objects: [] }]);
    await expectBlocked([{ objects: [match], total: 2 }, { objects: [other], total: false }], 1);
  });

  it("blocks writes on a repeated identity even if the matching fields change", async () => {
    const duplicate = { ...other, id: "001" };
    await expectBlocked([{ objects: [match, duplicate], total: 2 }]);
    await expectBlocked([{ objects: [match] }, { objects: [duplicate], total: 2 }]);
    if (resource === "CheckAccount") {
      await expectBlocked([{ objects: [match] }, { objects: [{ id: 1, name: "Other" }], total: 2 }]);
      await expectBlocked([{ objects: [{ ...match, objectName: "Part" }], total: 1 }]);
    }
  });

  it("writes only after a capped scan reaches the original total", async () => {
    const { error, calls } = await run([{ objects: [match], total: "2" }, { objects: [other] }]);
    expect(error).toBeUndefined();
    expect(calls.slice(0, 2)).toEqual([`get /${resource}`, `get /${resource}`]);
    expect(calls[2]).toMatch(/^put /);
  });
});
