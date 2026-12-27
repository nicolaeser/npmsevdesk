import { describe, expect, it } from "vitest";
import { fetchAll, paginate, type PaginationRequest } from "../src/utils/pagination.js";

describe("pagination helpers", () => {
  it("continues by returned count until total is reached", async () => {
    const requests: PaginationRequest[] = [];
    const pages = [
      { data: [1, 2], pagination: { total: 3 }, json: { page: 1 }, raw: { page: 1 } },
      { data: [3], pagination: { total: 3 }, json: { page: 2 }, raw: { page: 2 } }
    ];
    const result = await fetchAll(
      async (request) => {
        requests.push(request);
        const page = pages.shift();
        if (!page) throw new Error("Unexpected page");
        return page;
      },
      { limit: 2 }
    );
    expect(result.items).toEqual([1, 2, 3]);
    expect(result.pages).toHaveLength(2);
    expect(requests).toEqual([
      { limit: 2, offset: 0, countAll: true },
      { limit: 2, offset: 2, countAll: true }
    ]);
  });

  it("follows capped pages without a total through the empty terminal page", async () => {
    const requests: PaginationRequest[] = [];
    const values = [[1, 2], [3, 4], [5], []];
    const result = await fetchAll(
      async (request) => {
        requests.push(request);
        const data = values.shift();
        return { data, json: { objects: data }, raw: { offset: request.offset } };
      },
      { offset: 7, limit: 250, maxPages: 4 }
    );
    expect(requests).toEqual(
      [7, 9, 11, 12].map((offset) => ({ limit: 250, offset, countAll: true }))
    );
    expect(result.items).toEqual([1, 2, 3, 4, 5]);
    expect(result.pages.map((page) => page.data)).toEqual([[1, 2], [3, 4], [5], []]);
    expect(result.json).toEqual(result.pages.map((page) => page.json));
    expect(result.raw).toEqual(result.pages.map((page) => page.raw));
  });

  it("rejects a repeated page before yielding it even when it would reach the total", async () => {
    const offsets: number[] = [];
    const pages = paginate(async ({ offset }) => {
      offsets.push(offset);
      return { data: [1, 2], pagination: { total: 4 }, json: { offset }, raw: {} };
    });
    expect(await pages.next()).toMatchObject({ done: false, value: { data: [1, 2] } });
    await expect(pages.next()).rejects.toThrow(/repeat.*offset/i);
    expect(offsets).toEqual([0, 2]);
  });

  it("rejects repeated data without IDs or a total even when the response metadata changes", async () => {
    const offsets: number[] = [];
    const scan = fetchAll(async ({ offset }) => {
      offsets.push(offset);
      if (offset > 1) throw new Error("Unexpected request");
      return { data: [{ label: "example" }], json: { offset }, raw: { offset } };
    });
    await expect(scan).rejects.toThrow(/repeat.*offset/i);
    expect(offsets).toEqual([0, 1]);
  });

  it("rejects a cycle of pages without entity IDs", async () => {
    const scan = fetchAll(async ({ offset }) => ({
      data: [offset % 2],
      pagination: { total: 3 },
      json: {},
      raw: {}
    }));
    await expect(scan).rejects.toThrow(/repeat.*offset/i);
  });

  it("compares adjacent pages even when custom rows cannot be serialized", async () => {
    const format = (value: number) => String(value);
    const pages = paginate(async () => ({ data: [{ format }], json: {}, raw: {} }));
    expect((await pages.next()).done).toBe(false);
    await expect(pages.next()).rejects.toThrow(/repeat.*offset/i);
  });

  it("detects overlapping identities across pages and distinguishes object types", async () => {
    const rows = [
      [{ objectName: "Order", id: 1 }],
      [{ objectName: "Invoice", id: 1 }],
      [{ objectName: "Order", id: 2 }, { objectName: "Order", id: "1" }]
    ];
    const pages = paginate(async () => ({ data: rows.shift(), json: {}, raw: {} }));
    expect((await pages.next()).done).toBe(false);
    expect((await pages.next()).done).toBe(false);
    await expect(pages.next()).rejects.toThrow(/repeat.*offset/i);
  });

  it("detects nonadjacent repetitions despite changes in JSON key order", async () => {
    const rows = [{ a: { x: 1, y: 2 }, b: 3 }, { b: 4 }, { b: 3, a: { y: 2, x: 1 } }];
    const scan = fetchAll(async ({ offset }) => ({
      data: [rows[offset]], pagination: { total: 3 }, json: {}, raw: {}
    }));
    await expect(scan).rejects.toThrow(/repeat.*offset/i);
  });

  it("treats a missing model as ambiguous and canonicalizes decimal IDs", async () => {
    for (const data of [
      [{ id: "01" }, { id: 1, objectName: "Invoice" }],
      [{ id: "1", objectName: "Order" }, { id: " 001 " }],
      [{ id: "01", objectName: "Order" }, { id: 1, objectName: "Order" }]
    ]) {
      const scan = paginate(async () => ({ data, json: {}, raw: {} }));
      await expect(scan.next()).rejects.toThrow(/repeat.*offset/i);
    }
  });

  it("uses the last known total even when the final page omits it", async () => {
    const scan = await fetchAll(async ({ offset }) => ({
      data: [offset], ...(offset === 7 ? { pagination: { total: 9 } } : {}), json: {}, raw: {}
    }), { offset: 7, maxPages: 2 });
    expect(scan.items).toEqual([7, 8]);
  });

  it.each([-1, 0, 0.5, NaN, Infinity, 2 ** 53])("rejects an impossible total %s before yielding", async (total) => {
    const pages = paginate(async () => ({ data: [1], pagination: { total }, json: {}, raw: {} }));
    await expect(pages.next()).rejects.toThrow(/total/i);
  });

  it("rejects an empty page before a previously reported total", async () => {
    const scan = fetchAll(async ({ offset }) => {
      if (offset === 0) return { data: [1], pagination: { total: 2 }, json: {}, raw: {} };
      return { data: [], json: {}, raw: {} };
    });
    await expect(scan).rejects.toThrow(/empty.*total/i);
  });

  it("allows an empty first page beyond the total", async () => {
    const result = await fetchAll(
      async () => ({ data: [], pagination: { total: 2 }, json: {}, raw: {} }),
      { offset: 3, maxPages: 1 }
    );
    expect(result.items).toEqual([]);
    expect(result.pages).toHaveLength(1);
  });

  it("stops before requesting an offset outside the safe integer range", async () => {
    const offsets: number[] = [];
    const scan = fetchAll(
      async ({ offset }) => {
        offsets.push(offset);
        return { data: [1], json: {}, raw: {} };
      },
      { offset: Number.MAX_SAFE_INTEGER }
    );
    await expect(scan).rejects.toThrow("pagination offset must be a safe integer");
    expect(offsets).toEqual([Number.MAX_SAFE_INTEGER]);
  });

  it("keeps the custom page ceiling for distinct pages with no end in sight", async () => {
    const offsets: number[] = [];
    const scan = fetchAll(
      async ({ offset }) => {
        offsets.push(offset);
        return { data: [offset], json: {}, raw: {} };
      },
      { limit: 1, maxPages: 2 }
    );
    await expect(scan).rejects.toThrow("Pagination exceeded 2 pages");
    expect(offsets).toEqual([0, 1]);
  });
});
