import axios from "axios";
import { describe, expect, it } from "vitest";
import { createSevdeskClient, type SevdeskClient } from "../src/client/sevdesk-client.js";
import { SevdeskConfigurationError, SevdeskResponseValidationError } from "../src/utils/errors.js";
import { SevdeskWorkflowError } from "../src/bundles/workflow.js";
import { adapter, jsonResponse, responseError } from "./helpers.js";

describe("root mutation workflow evidence", () => {
  const documentUpdates = [
    {
      objectName: "Invoice",
      update: (client: SevdeskClient) => client.invoices.update(1, { header: "After" })
    },
    {
      objectName: "Order",
      update: (client: SevdeskClient) => client.orders.update(1, { header: "After" })
    },
    {
      objectName: "CreditNote",
      update: (client: SevdeskClient) => client.creditNotes.update(1, { header: "After" })
    },
    {
      objectName: "Voucher",
      update: (client: SevdeskClient) => client.vouchers.update(1, { description: "After" })
    }
  ];
  it.each(documentUpdates)(
    "stops $objectName mutations when the draft belongs to another ID",
    async ({ objectName, update }) => {
      const calls: string[] = [];
      const client = createSevdeskClient({
        apiToken: "test-token",
        axiosInstance: axios.create({
          adapter: adapter((config) => {
            calls.push(`${config.method}:${config.url}`);
            return jsonResponse(config, {
              objects: [{ id: "2", objectName, status: objectName === "Voucher" ? "50" : "100" }]
            });
          })
        })
      });
      await expect(update(client)).rejects.toMatchObject({
        cause: expect.any(SevdeskResponseValidationError),
        completedSteps: [],
        partial: {}
      });
      expect(calls).toEqual([`get:/${objectName}/1`]);
      if (objectName === "Invoice" || objectName === "Order") {
        const bundle = objectName === "Invoice" ? client.invoices : client.orders;
        await expect(bundle.delete(1, { confirm: true })).rejects.toBeInstanceOf(
          SevdeskResponseValidationError
        );
        expect(calls).toEqual([`get:/${objectName}/1`, `get:/${objectName}/1`]);
      }
    }
  );
  it.each(documentUpdates)(
    "retains the $objectName write receipt when the final read returns a different ID",
    async ({ objectName, update }) => {
      const calls: string[] = [];
      const client = createSevdeskClient({
        apiToken: "test-token",
        axiosInstance: axios.create({
          adapter: adapter((config) => {
            calls.push(`${config.method}:${config.url}`);
            const id = calls.length === 1 ? "001" : "2";
            if (config.method === "put") return jsonResponse(config, {});
            return jsonResponse(config, {
              objects: [{ id, objectName, status: objectName === "Voucher" ? "50" : "100" }]
            });
          })
        })
      });
      await expect(update(client)).rejects.toMatchObject({
        cause: expect.any(SevdeskResponseValidationError),
        partial: { before: { id: "1" }, receipt: { performed: true } },
        retrySafe: false
      });
      expect(calls).toEqual([`get:/${objectName}/1`, `put:/${objectName}/1`, `get:/${objectName}/1`]);
    }
  );
  it("checks invoice position and parent identities before and after the write", async () => {
    const calls: string[] = [];
    let positionId: string | undefined;
    let invoiceId = "2";
    const client = createSevdeskClient({
      apiToken: "test-token",
      axiosInstance: axios.create({
        adapter: adapter((config) => {
          calls.push(`${config.method}:${config.url}`);
          if (config.url === "/InvoicePos") {
            return jsonResponse(config, {
              objects: [{
                id: positionId,
                objectName: "InvoicePos",
                invoice: { id: calls.length > 3 ? "2" : "1", objectName: "Invoice" }
              }]
            });
          }
          return jsonResponse(config, {
            objects: [{ id: invoiceId, objectName: "Invoice", status: "100" }]
          });
        })
      })
    });
    const update = () => client.invoices.updatePosition(9, { price: 25 });
    await expect(update()).rejects.toMatchObject({
      failedOperationId: "getInvoicePos",
      cause: expect.any(SevdeskResponseValidationError)
    });
    expect(calls).toEqual(["get:/InvoicePos"]);
    calls.length = 0;
    positionId = "9";
    await expect(update()).rejects.toMatchObject({
      failedOperationId: "getInvoiceById",
      cause: expect.any(SevdeskResponseValidationError)
    });
    expect(calls).toEqual(["get:/InvoicePos", "get:/Invoice/1"]);
    calls.length = 0;
    invoiceId = "1";
    await expect(update()).rejects.toMatchObject({
      failedOperationId: "getInvoicePos",
      cause: expect.any(SevdeskResponseValidationError),
      partial: { before: { id: "1" }, receipt: { operationId: "updateInvoicePos" } }
    });
    expect(calls).toEqual(["get:/InvoicePos", "get:/Invoice/1", "put:/InvoicePos/9", "get:/InvoicePos"]);
  });
  it("rejects a contact-kind mismatch before sending the update", async () => {
    let putCalls = 0;
    const client = createSevdeskClient({
      apiToken: "test-token",
      axiosInstance: axios.create({
        adapter: adapter((config) => {
          if (config.method === "put") {
            putCalls += 1;
          }
          return jsonResponse(config, {
            objects: [
              {
                id: "7",
                objectName: "Contact",
                surename: "Ada",
                familyname: "Lovelace",
                status: "100"
              }
            ]
          });
        })
      })
    });
    await expect(
      client.contacts.update(7, { kind: "organisation", name: "Lovelace Ltd" })
    ).rejects.toBeInstanceOf(SevdeskConfigurationError);
    expect(putCalls).toBe(0);
  });
  it("preserves a successful invoice PUT when final hydration fails", async () => {
    let getCalls = 0;
    const client = createSevdeskClient({
      apiToken: "test-token",
      retries: false,
      axiosInstance: axios.create({
        adapter: adapter((config) => {
          if (config.method === "get") {
            getCalls += 1;
            if (getCalls > 1) {
              return Promise.reject(
                responseError(config, 503, { message: "temporarily unavailable" })
              );
            }
            return jsonResponse(config, {
              objects: [
                {
                  id: "42",
                  objectName: "Invoice",
                  status: "100",
                  header: "Before",
                  invoiceType: "RE"
                }
              ]
            });
          }
          return jsonResponse(config, {
            objects: {
              id: "42",
              objectName: "Invoice",
              status: "100",
              header: "After",
              invoiceType: "RE"
            }
          });
        })
      })
    });
    let caught: unknown;
    try {
      await client.invoices.update(42, { header: "After" });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SevdeskWorkflowError);
    const error = caught as SevdeskWorkflowError<
      {
        readonly before?: { readonly id: string };
        readonly receipt?: { readonly operationId: "updateInvoiceById"; readonly performed: true };
      },
      "invoices.update",
      "getInvoiceById" | "updateInvoiceById"
    >;
    expect(error.failedOperationId).toBe("getInvoiceById");
    expect(error.completedSteps.map((step) => step.operationId)).toEqual([
      "getInvoiceById",
      "updateInvoiceById"
    ]);
    expect(error.partial.before?.id).toBe("42");
    expect(error.partial.receipt).toMatchObject({
      performed: true,
      operationId: "updateInvoiceById",
      status: 200
    });
    expect(error.retrySafe).toBe(false);
  });
  it("never retries an order workflow write even when unsafe retries are globally enabled", async () => {
    let putCalls = 0;
    const client = createSevdeskClient({
      apiToken: "test-token",
      retries: {
        attempts: 2,
        baseDelayMs: 0,
        maxDelayMs: 0,
        unsafeOperations: true
      },
      axiosInstance: axios.create({
        adapter: adapter((config) => {
          if (config.method === "put") {
            putCalls += 1;
            return Promise.reject(responseError(config, 503, { message: "write outcome unknown" }));
          }
          return jsonResponse(config, {
            objects: [
              {
                id: "9",
                objectName: "Order",
                status: "100",
                header: "AN-9",
                orderType: "AN"
              }
            ]
          });
        })
      })
    });
    await expect(client.orders.update(9, { header: "After" })).rejects.toBeInstanceOf(
      SevdeskWorkflowError
    );
    expect(putCalls).toBe(1);
  });
});
