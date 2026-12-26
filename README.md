Agents should start at `.ai/BASE.md`.

# npmsevdesk

Unofficial TypeScript SDK for the [sevdesk](https://sevdesk.de) API. Axios-based, ESM and CommonJS, Node.js 24+. Not affiliated with sevdesk GmbH.

```sh
npm install npmsevdesk
```

## Quick start

Send the API token in `Authorization` as-is. Do not add `Bearer`. Use HTTPS.

```ts
import { InvoiceStatus, createSevdeskClient } from "npmsevdesk";

const client = createSevdeskClient({
  apiToken: process.env.SEVDESK_API_TOKEN!
});

const invoices = await client.invoices.list({
  status: InvoiceStatus.OPEN,
  limit: 50
});

console.log(invoices.data[0]?.status, invoices.data[0]?.semantic.invoiceType);
client.dispose();
```

`createSevdeskClient` is transport and auth only. Status maps and tax rules are not constructor config.

## What to call

- Use `client.contacts`, `invoices`, `orders`, `orderPositions`, `creditNotes`, `vouchers`, `documents`, `payments`, `reminders`, `layout`, `parts`, `sequences`, `users`, `checkAccounts`, `transactions`, `privateTransactionRules`, `costCentres`, `exports`, `reports`, `tags` and `textTemplates` for modeled business flows. The same objects are also on `client.bundles`.
- Use `client.lookup` for an exact customer number, IBAN, part, country or cost centre. Strict lookups reject zero or multiple matches. `find*` returns `undefined` for zero matches and rejects ambiguous matches.
- `client.taxes` for German sale plans and priced lines. Prefer `resolveSale()` / `quoteSale()`.
- `client.raw.<resource>.<operationId>({ path, query, body })` for one generated OpenAPI call. Keep that envelope; do not flatten it.
- `client.request()` only for an endpoint that is not generated.

Prefer `exports.datevCsv()` over the deprecated synchronous `exports.legacyDatevCsv()`. The raw `invoice.updateStatus` operation is deprecated because sevdesk has announced removal of `changeStatus`. Use the invoice action that matches your intent, such as `book`, `markAsSent` or `resetToDraft`.

Curated `result.data` is the normalized view. `objects`, `json`, and `raw` stay wire-shaped. Status is `{ status, statusCode, statusKnown }`. Other coded fields live under `semantic.<field>`.

## Voucher positions and assets

Read `position.isAsset` from `result.data` after `vouchers.listPositions(id)` or from `result.data.positions` after `vouchers.create(...)`. Check for `true`, `false` or `undefined` (missing or unrecognized). `net` becomes a boolean too, but an unrecognized value stays as sevdesk sent it. When upgrading from 0.5.0, replace comparisons of either field with `"1"` or `"0"`. For a raw row, use `readVoucherPositionAsset(row)` from `npmsevdesk`. It accepts booleans, 1/0 and their string forms, including `"false"`. Never use `Boolean(row.isAsset)` on wire data. Factory inputs take booleans.

For a bookkeeping 2.0 expense voucher, reuse the tenant's ReceiptGuidance across positions.

```ts
import { matchVoucherPositionGuidance } from "npmsevdesk";

const guidance = await client.taxes.listGuidance({ scope: "expense" });
const page = await client.vouchers.listPositions(voucherId, { embed: ["accountDatev"] });
const lines = page.data.map((position) => ({
  id: position.id,
  isAsset: position.isAsset,
  match: matchVoucherPositionGuidance(position, guidance.data)
}));
```

Only a unique `accountDatev.id` match yields `match.guidance`, including the account number, name when available, and allowed tax rules. Otherwise inspect `match.reason`. Use `client.taxes.getProfile()` to identify the bookkeeping system. For 1.0, embed `accountingType`. The [sevdesk OpenAPI](https://api.sevdesk.de/openapi.yaml) mentions GET `AccountingType` in the voucher description without a response schema. `client.vouchers.listAccountingTypes()` checks the reference identity and leaves additional fields typed as `unknown`.

The flag records whether sevdesk treats the position as a depreciable asset. The OpenAPI defines no GWG (low-value asset) flag or dedicated asset register operation. Account guidance alone cannot establish asset status, depreciation or tax treatment.

## Cost centres

Use `client.costCentres.list()` for a page and `client.costCentres.get(id)` for one cost centre. Exact matches scan all pages. Keep the tenant's number as a string, including leading zeros.

```ts
import { createSevdeskClient, refs } from "npmsevdesk";

const client = createSevdeskClient({ apiToken: process.env.SEVDESK_API_TOKEN! });
try {
  const match = await client.lookup.costCentre({ number: "0010" });
  const costCentre = refs.costCentre(Number(match.data.id));
  const page = await client.invoices.list({ costCentre, limit: 25 });
  console.log(page.pagination.returned);
} finally {
  client.dispose();
}
```

The same `costCentre` reference works in list filters, create payloads and draft updates for invoices, credit notes and vouchers. To manage the records themselves, use `costCentres.create`, `update` or `delete(id, { confirm: true })`.

The [sevdesk OpenAPI](https://api.sevdesk.de/openapi.yaml) describes cost centre references and filters. The collection and write routes follow the [CostCentre API documentation in a published PHP client](https://github.com/Pommespanzer/sevdesk-php-client/blob/master/docs/Api/CostCentreApi.md). Local tests verify request encoding and response handling with simulated responses. Verify route availability and field persistence in a disposable tenant before relying on production writes.

## Numbers vs type codes

`InvoiceType.NORMAL` is the official `"RE"` document class. It does not change when a tenant customizes the printed invoice name or number range. `invoiceNumber` and `customerNumber` are ordinary strings (`INV-2024-0001`, `CUST-42`). See `examples/12-tenant-identifiers.ts`.

For e-invoices, `einvoiceReference` sets which reference the number in `customerInternalNote` is, such as `EInvoiceReferenceType.PURCHASE_ORDER` (`"BT-13"`). Any type other than `CUSTOM` requires `propertyIsEInvoice: true` and a non-empty note. Factory create and `invoices.update()` accept it. An update uses the loaded draft when the patch omits the flag or the note, and sends only the fields the caller set. `propertyEInvoiceMail` is the recipient address on invoice and credit-note create and update; `null` clears it. Credit notes also accept `propertyIsEInvoice` on create and update. The official OpenAPI documents `propertyIsEInvoice` on invoice create, not on invoice update, credit notes, or these mail and reference fields. A live tenant has not confirmed that the API persists the extra fields.

## Writes

Creating, sending, booking, deleting, and similar calls change sevdesk. Draft changes check the requested ID and document status. `creditNotes.sendByPrinting(id, { confirm: true })` changes the send state and returns a PDF. Use `creditNotes.getPdf(id)` to download a copy without marking it as sent. Use a disposable tenant for experiments.

After `create`, `result.data.positions` is also empty when sevdesk returns no usable position list. The document was still saved, so check `result.objects` instead of creating it again.

Invoice finalization and contact create are multi-request workflows, not transactions.

## Examples

Copy-paste programs live in `examples/`. They compile against the public package API.

- `01-client-and-enums.ts` — client setup and semantic enums
- `03-create-and-finalize-invoice.ts` — draft, send, book
- `05-exact-lookups.ts` — customer number, IBAN, part, country
- `08-tax-resolution-and-json.ts` — sale tax plans
- `12-tenant-identifiers.ts` — custom numbers vs `"RE"`, e-invoice reference, mail, and credit-note flag
- `13-sequences-users-and-dates.ts` — next numbers, users, dates, invoice positions
- `14-remaining-curated.ts` — check accounts, transactions, tags, text templates, exports, reports
- `15-cost-centres.ts` — list, exact lookup, assignment and cost centre management
- `16-contact-api.ts` — custom field searches and definitions, accounting details and contact lists
- `17-positions.ts` — positions, order discounts, related objects and draft position changes
- `18-documents-and-rules.ts` — document filters and private transaction rules
- `19-document-actions.ts` — partial payments, credit note printing and draft deletion
- `20-voucher-position-assets.ts` — asset flags, all position pages and bookkeeping 1.0/2.0 account guidance

## Requirements

Node.js 24 or newer. CI tests Node.js 24.0.0, the current Node.js 24 release, and Node.js 26.
Axios is the only runtime dependency.
