Agents should start at `.ai/BASE.md`.

# npmsevdesk

Unofficial TypeScript SDK for the [sevdesk](https://sevdesk.de) API. Axios-based, ESM and CommonJS, Node.js 26+. Not affiliated with sevdesk GmbH.

```sh
npm install npmsevdesk
```

## Upgrading from 0.6

Version 0.7 requires Node.js 26 or newer. Upgrade your development, CI and production runtimes before updating the SDK. Projects on Node.js 24 can stay on `npmsevdesk@0.6.0`.

- Treat a failed [pagination](#pagination) scan as incomplete. Repeated pages, overlapping IDs and inconsistent totals now stop the scan. Use one `vouchers.listAccountingTypes()` call for bookkeeping 1.0 accounts.
- Review [response types](#reading-responses) for amounts, tax rule IDs, credit notes and DATEV progress. Check that a voucher position's `net` value is a boolean before using it.
- Move any declared filters from `extraQuery` to `query`. Duplicate filter names now fail before the request.

## Changes in 0.8.0

New methods cover six sevdesk requests that previously needed `client.request()`. Existing calls behave as before.

- **Countries.** `countries.getTable()`, `countries.getByCode(code)` and `countries.list()` read sevdesk's live country list, which `lookup.country` rejects. See [countries](#countries).
- **Payment methods.** `paymentMethods.list()` returns the IDs that `refs.paymentMethod(id)` needs, for example for e-invoices.
- **Your own company.** `company.get()` reads the company the API token belongs to.
- **Letters.** `sendByPost` and `listLetterJobs` on `invoices`, `creditNotes` and `orders`. Sending costs money. See [letters by post](#letters-by-post).
- **Credit notes for an invoice.** `creditNotes.create` accepts `refSrcInvoice: refs.invoice(id)`, `deliveryDate` and `deliveryDateUntil`. See [correcting an invoice](#correcting-an-invoice).

## Changes in 0.7.3

Live checks against a tenant with bookkeeping system 2.0 found these errors. Update if you use exports, reports or DATEV jobs.

- **Date filters.** `exports.*` and `reports.*` passed dates through unchanged. For most of these endpoints sevdesk then answers with status 200 and an empty file. The SDK now always sends Unix seconds. See [dates](#dates).
- **ZIP exports.** `exports.voucherZip` and `exports.invoiceZip` returned no content. They now return the complete file. `download: true` also works for CSV exports and reports.
- **Reports.** `reports.vouchers` failed without a `view`. All three document reports now use `"all"` by default.
- **DATEV.** `exports.datevCsv` and `exports.datevXml` now use POST, because sevdesk rejects the documented GET. `exports.progress` accepts fractional values. `exports.downloadHash` returns `{ progressHash }` and `exports.jobDownloadInfo` returns a single object, as sevdesk sends them.
- **New.** `vouchers.downloadDocument(id)`, `documents.download(id)`, `exports.getConfig(sevClientId)` and the tax rules 15, 16 and 22. Vouchers also accept rule 21. See [tax rules for vouchers](#tax-rules-for-vouchers).
- **Credit notes.** The categories `PROVISION` (the default), `ROYALTY_ASSIGNED` and `ROYALTY_UNASSIGNED` now take expense tax rules. Sales rules never worked for them in bookkeeping system 2.0. See [tax rules for credit notes](#tax-rules-for-credit-notes).
- **Reminders.** `reminders.checkEligibility` and `reminders.create` reported `NO_OUTSTANDING_BALANCE` for unpaid invoices, because sevdesk's reminder debit endpoint returns 0. The balance now comes from `sumGross` and `paidAmount` of the invoice. If `paidAmount` is missing on a partially paid invoice, the reason is `UNDETERMINABLE_BALANCE`.
- **German calendar days.** Reminders read `2026-12-14T00:00:00+01:00` as 13 December and called invoices overdue one day too early. They now count German calendar days. `formatSevdeskDate`, `checkAccounts.balanceAt` with a `Date` and the year and month of `sequences.next` also use the German day instead of the time zone of the machine.
- **E-invoices.** `invoices.create` and `invoices.update` accept `addressName`, `addressStreet`, `addressZip` and `addressCity`. `invoices.update` also accepts `paymentMethod`. See [valid e-invoices](#valid-e-invoices).
- **Unknown update fields.** Curated `update` methods now reject fields they do not support. Before, most of them dropped such fields without an error.
- **Parts and custom fields.** `parts.getStock` accepts the stock as text, and `stock` in all part results is now a number. `contacts.customFields.settings.create` accepts the single object sevdesk returns. Before, it failed although the field had been created.
- **Stricter checks.** Exports and reports reject invalid dates, reversed ranges and responses without a file. Before, they returned an empty result.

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

- Use `client.contacts`, `invoices`, `orders`, `orderPositions`, `creditNotes`, `vouchers`, `documents`, `payments`, `reminders`, `layout`, `parts`, `sequences`, `users`, `company`, `countries`, `paymentMethods`, `checkAccounts`, `transactions`, `privateTransactionRules`, `costCentres`, `exports`, `reports`, `tags` and `textTemplates` for modeled business flows. The same objects are also on `client.bundles`.
- Use `client.lookup` for an exact customer number, IBAN, part or cost centre, and `client.countries` for [countries](#countries). Strict lookups reject zero or multiple matches. `find*` returns `undefined` for zero matches and rejects ambiguous matches.
- `client.taxes` for German sale plans and priced lines. Prefer `resolveSale()` / `quoteSale()`.
- `client.raw.<resource>.<operationId>({ path, query, body })` for one generated OpenAPI call. Keep that envelope; do not flatten it.
- `client.request()` only for an endpoint that is not generated.

Use `exports.datevCsv()` for DATEV. `exports.legacyDatevCsv()` is no longer available on the server: sevdesk removed `GET /Export/datevCSV` and answers with 404, which raises `SevdeskNotFoundError`. The raw `invoice.updateStatus` operation is deprecated because sevdesk has announced removal of `changeStatus`. Use the invoice action that matches your intent, such as `book`, `markAsSent` or `resetToDraft`.

Use `query` for declared parameters. Reserve `extraQuery` for additional filters. For example, an invoice query with a `contact` filter cannot also set `extraQuery["contact[id]"]`. The client checks reserved names even when you omit the typed filter.

For recurring vouchers, `VoucherRecurringInterval.MONTHLY` sends `"P0Y1M0W"` from the [sevdesk voucher schema](https://api.sevdesk.de/openapi.yaml). The voucher description also lists short forms. Existing `RecurringInterval.MONTHLY` and `"monthly"` inputs still send `"P0Y1M"`. Both forms read back as `semantic.recurringInterval.name === "MONTHLY"` with the original code. See `examples/01-client-and-enums.ts`.

## Reading responses

Curated `result.data` is the normalized view. `objects`, `json` and `raw` retain the wire values. Getters verify the requested ID. Invoice position reads also check the parent invoice when sevdesk includes it.

- Contacts, documents such as invoices and orders, and parts with a status use `{ status, statusCode, statusKnown }`. Other modeled codes live under `semantic.<field>`. Unknown numeric codes keep their numeric value.
- Document `taxRule.id` can be a number or a documented string ID. Use `semantic.taxRule` for the numeric rule code and its name. The curated builders still send numeric IDs.
- Check accounts and transactions retain their optional wire `status` for compatibility. When present, pass it to `normalizeCheckAccountStatus` or `normalizeTransactionStatus` from `npmsevdesk` for the same three fields. For example, `"100"` means `ACTIVE` for an account and `CREATED` for a transaction. See `examples/14-remaining-curated.ts`.
- Part `stock` is a number in curated data, and raw responses contain it as text. The prices and the tax rate of a part can also arrive as text and stay unchanged.
- Transaction `amount` and contact `defaultDiscountAmount` are optional numbers in curated data. Raw responses can contain numbers or decimal strings. A contact discount of `null` stays in the wire response and is omitted from curated data. An explicit zero remains zero. Use the original decimal string when exact decimal arithmetic is required. Invalid amounts raise `SevdeskResponseValidationError`.
- `client.exports.progress(hash)` returns an array of progress states or a single state with `current` and `total`. Live responses contained a single state with fractional values. Use `Array.isArray(result.data)` to distinguish the two forms. See `examples/14-remaining-curated.ts`.
- An omitted optional `objects` array on a raw read gives `undefined` in `data` and `objects`. Curated collection reads require an array. A raw `updatecreditNote` response can contain a single credit note or wrap an array in `objects`. Check `Array.isArray(result.data)` before using array methods.

## Pagination

Use `paginate` to process pages as they arrive or `fetchAll` to collect `items`, `pages`, `json` and `raw`. Pass the helper's `limit`, `offset` and `countAll` through to each request.

```ts
import { fetchAll } from "npmsevdesk";

const positions = await fetchAll(
  (page) => client.vouchers.listPositions(voucherId, page),
  { limit: 50, maxPages: 100 }
);
```

Both helpers default to a limit of 100, offset 0 and a maximum of 10,000 pages. They advance by the number of rows returned because the server can cap the page size. They stop at the reported total. Without a total, they continue past short pages until an empty page arrives. That final page counts toward `maxPages`.

A reported total must be a nonnegative safe integer. The SDK also accepts decimal integer strings on the wire. The helpers remember the total if later pages omit it. They throw `RangeError` if it changes, the rows exceed it, a page is empty too early, or the scan exceeds `maxPages`. A malformed wire total raises `SevdeskResponseValidationError`. A short nonempty page without a total leaves `pagination.hasMore` undefined. An empty page never advertises the same offset again.

The helpers assume unique entities, including within a page. For example, IDs `"001"` and `1` match unless both rows specify different `objectName` values. For rows without IDs, identical pages are indistinguishable from an ignored offset. A repeated identity or repeated page raises `RangeError` before `paginate` yields that page. Treat earlier pages as incomplete on failure. `fetchAll` rejects without returning a partial collection. Payment booking by selector and contact upsert stop before writing if the lookup fails.

### Unknown totals

With `countAll: true`, sevdesk can send `total: null` for four lists that belong to a single document:

- `invoices.listPositions` (accepted since 0.7.1)
- `orders.listPositions`, `orders.listDiscounts` and `orders.listRelatedObjects` (accepted since 0.7.2)

The SDK treats `null` as an unknown count only for these operations. Both raw and curated results preserve `null` in `json.total` and `raw.data.total`, whose TypeScript types include `null`. The SDK omits `pagination.total` when the count is unknown. An explicit zero remains zero.

`pagination.returned` counts rows on this page only. A short nonempty page with an unknown total cannot establish completeness. The invoice endpoint can repeat positions at different offsets even without `countAll`. See [the invoice positions example](https://github.com/nicolaeser/npmsevdesk/blob/main/examples/13-sequences-users-and-dates.ts).

### All positions of an order

`GET /Order/{orderId}/getPositions` ignores `limit` and `offset` and sends every row each time. `paginate` and `fetchAll` therefore stop `orders.listPositions` with a `RangeError` for repeated data. Use the filtered `orderPositions.list` instead, which counts and pages correctly.

```ts
import { fetchAll, refs } from "npmsevdesk";

const lines = await fetchAll(
  (page) => client.orderPositions.list({ order: refs.order(orderId), ...page }),
  { limit: 50 }
);
```

`textTemplates.list` also receives every row regardless of `limit` and `offset`, but its `total` is correct. Read it once from offset 0.

## Voucher positions and assets

Read `position.isAsset` from `result.data` after `vouchers.listPositions(id)` or from `result.data.positions` after `vouchers.create(...)`. Check for `true`, `false` or `undefined` (missing or unrecognized). Recognized `net` values become booleans. Other values stay as sevdesk sent them, so narrow `net` with `typeof position.net === "boolean"` before use. When upgrading from 0.5.0, replace comparisons of either field with `"1"` or `"0"`. For a raw row, use `readVoucherPositionAsset(row)` from `npmsevdesk`. It accepts booleans, 1/0 and their string forms, including `"false"`. Never use `Boolean(row.isAsset)` on wire data. Factory inputs take booleans.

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

Pagination support for `GET /AccountingType` is undocumented. Example 20 reads it once and flags positions without a unique match in that response for review. A missing match does not establish that the account is absent from the tenant.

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

## Countries

sevdesk's country list contains a row with the code `unknown` and repeats some codes. `GB` stands for United Kingdom, Great Britain and England, `AE` for United Arab Emirates and Dubai. `lookup.country` rejects this list, so use `client.countries`. For OSS sales, pass the row from `getByCode` as `destinationCountry` to `taxes.resolveSale()` or `quoteSale()`, because their own lookup fails the same way.

```ts
import { refs } from "npmsevdesk";

const { data: table } = await client.countries.getTable();
const code = table.codeById[contactCountryId]; // "GB" for each of the three rows
const id = table.idByCode["GB"]; // the ID of United Kingdom

const country = await client.countries.getByCode("GB");
const addressCountry = refs.country(Number(country.data.id));
```

- **Repeated codes.** The SDK takes the only row whose `nameEn` is the English name of the country in `Intl.DisplayNames`. It never picks one of several rows.
- **Unclear codes.** If no single row fits, only this country is refused. Its code is in `table.ambiguousCodes` and missing from `idByCode`, and `getByCode` raises `SevdeskLookupAmbiguityError`. All other countries stay usable.
- **Missing codes.** `getByCode` raises `SevdeskLookupNotFoundError`. `"EL"` is read as `"GR"`.
- **Caching.** Each call reads the whole list, usually with one request. `table` is plain JSON, so you can cache it.
- **Incomplete lists.** An incomplete or empty list raises an error instead of returning a partial table.

`countries.list()` returns every row page by page. `code` is upper case there, or `null` for a row without an ISO code.

## Your company and payment methods

`client.company.get()` returns the company of the API token (`SevClient` in sevdesk), such as name, address, tax numbers, bank details and account `type`. `smallSettlement`, `showNet` and `printDeliveryDate` are booleans in `result.data`. They are missing if sevdesk sends no recognizable value. Treat the result as confidential.

`client.paymentMethods.list()` returns the payment methods with `id` and `name`.

The official OpenAPI describes neither route. Both were checked against live tenants.

## Letters by post

`sendByPost` orders a printed letter from sevdesk. **It costs money and cannot be undone.**

```ts
const sent = await client.invoices.sendByPost(invoiceId, { confirm: true }, { timeoutMs: 60_000 });
console.log(sent.data.letterJobs[0]?.id);

const jobs = await client.invoices.listLetterJobs(invoiceId, { signal });
```

Both methods also exist on `client.creditNotes` and `client.orders`.

- **No repeats.** The SDK sends the request once. It ignores every retry setting, also for the raw operations.
- **Unclear outcome.** After a timeout, a network error, a 5xx response or `SevdeskResponseValidationError`, the letter may already be ordered. Check `listLetterJobs` before you decide to send again.
- **Letter jobs.** `sent.data.letterJobs` contains the jobs named in the response and can be empty after a successful order.
- **Status.** `listLetterJobs` returns an empty list if there is no job. It raises an error if the response is unreadable, so an empty list never hides a problem.
- **Fields.** `id` is a string or `null`. Fields such as `statusMsg`, `jobCreated`, `jobConfirmed` and `chargedPrice` are typed as `unknown`, because sevdesk does not document them.

Sending was tested only with simulated responses, never against sevdesk. Live reads have returned only empty lists so far.

## Numbers vs type codes

`InvoiceType.NORMAL` is the official `"RE"` document class. It does not change when a tenant customizes the printed invoice name or number range. `invoiceNumber` and `customerNumber` are ordinary strings (`INV-2024-0001`, `CUST-42`). See `examples/12-tenant-identifiers.ts`.

For e-invoices, `einvoiceReference` sets which reference the number in `customerInternalNote` is, such as `EInvoiceReferenceType.PURCHASE_ORDER` (`"BT-13"`). Any type other than `CUSTOM` requires `propertyIsEInvoice: true` and a non-empty note. Factory create and `invoices.update()` accept it. An update uses the loaded draft when the patch omits the flag or the note, and sends only the fields the caller set. `propertyEInvoiceMail` is the recipient address on invoice and credit-note create and update; `null` clears it. Credit notes also accept `propertyIsEInvoice` on create and update. The official OpenAPI documents `propertyIsEInvoice` on invoice create, not on invoice update, credit notes, or these mail and reference fields. A live tenant has not confirmed that the API persists the extra fields.

### Valid e-invoices

`invoices.getXml(id)` works only if the draft contains all required data. `takeDefaultAddress` fills only the text field `address`, not the structured address. Set these fields with `invoices.create`:

```ts
const created = await client.invoices.create({
  invoice: {
    invoiceNumber,
    invoiceDate: "14.12.2026",
    deliveryDate: "14.12.2026",
    contact: refs.contact(contactId),
    contactPerson: refs.sevUser(userId),
    currency: "EUR",
    propertyIsEInvoice: true,
    addressName: "Example GmbH",
    addressStreet: "Example Street 1",
    addressZip: "01067",
    addressCity: "Dresden",
    paymentMethod: refs.paymentMethod(paymentMethodId),
    tax
  },
  positions
});
const xml = await client.invoices.getXml(created.data.invoice.id);
```

- **Missing data.** sevdesk answers `getXml` with 400 and code 830, and lists the fields under `missing information`, such as `document_addressCity`, `document_addressZip` or `document_paymentMethod`. Add them to an existing draft with `invoices.update`.
- **Invoice number.** Without `invoiceNumber`, a new draft has no number yet, and `getXml` fails with code 832. sevdesk assigns the next number with the first `invoices.update`.
- **Two addresses.** The structured fields do not change the printed text in `address`. Set both if they should match.
- **Account data.** sevdesk also needs the address, bank details, contact data and tax number of your account, and the buyer reference and email address of the contact.

## PDF files

`invoices.getPdf(id)`, `creditNotes.getPdf(id)` and `orders.getPdf(id, { confirmCommit: true })` return the file name, MIME type and Base64 content in `result.data`. Pass `result.data` to `fileEnvelopeBytes` from `npmsevdesk` to get the bytes. See `examples/11-layout-pdf-xml-and-parts.ts`.

- **Fixed in 0.7.2.** Earlier versions always sent `download`. sevdesk then answers with the bare PDF instead of the documented JSON, even for `download=false`, so all three methods failed with `SevdeskResponseValidationError`. They no longer send the parameter.
- **The `download` option** remains for compatibility and only controls a local check. By default and with `true`, a response without content raises `SevdeskResponseValidationError`. With `false`, the SDK also accepts a file name or MIME type without content.
- **Send state.** The methods send `preventSendBy=true`, so sevdesk does not mark the document as sent. Only `markAsDownloaded: true` changes that.
- **File names of drafts** can be just `.pdf`, as observed for a draft credit note. The SDK returns the name unchanged, so choose your own before saving the file.
- **Raw calls.** Omit `download` from `invoiceGetPdf`, `creditNoteGetPdf` and `orderGetPdf`, and set `preventSendBy: true` yourself. With `download`, the client decodes the binary PDF as text, which damages the file beyond repair. Without it, read `mimetype` and `base64Encoded` from the raw envelope. The types also keep the OpenAPI spellings `mimeType` and `base64encoded` for compatibility, but sevdesk did not send them in live checks of all three endpoints. Curated results always use `mimeType` and `base64Encoded`.

## Exports and reports

`client.exports` creates CSV and ZIP files, `client.reports` creates PDF lists. Both return the file name, MIME type and Base64 content in `result.data`. Pass it to `fileEnvelopeBytes` to get the bytes.

```ts
import { fileEnvelopeBytes } from "npmsevdesk";

const zip = await client.exports.voucherZip({
  filter: { startDate: "2026-12-01", endDate: "2026-12-31" }
});
const bytes = fileEnvelopeBytes(zip.data);
```

- **ZIP files.** `voucherZip` and `invoiceZip` always send `download=true`, whatever `download` you pass, because sevdesk returns no content otherwise. Without a match the ZIP contains only `readme.txt`.
- **`download: true`** makes sevdesk send the bare file for CSV exports and reports. The SDK converts it to the same envelope in `data`, `objects`, `json` and `raw.data`. The original content type stays in `result.raw.headers`.
- **Report views.** `view` defaults to `"all"` for vouchers, invoices and orders. Contact reports have no view.
- **Stalled lists.** sevdesk can stop answering `exports.vouchers` and `exports.invoices` when the range contains documents. This is a server problem that also affected plain requests without the SDK. Use the report or the ZIP for the same range, or try again later.
- **Raw calls.** Pass Unix seconds yourself. Raw calls decode a bare file as text, which damages ZIP and PDF files, so use the curated methods for them. `raw.report.reportVoucher` needs `extraQuery: { view: "all" }`.

### Dates

`startDate`, `endDate`, `startPayDate` and `endPayDate` accept these forms:

| Input | Meaning |
| --- | --- |
| `"2026-12-31"` or `"31.12.2026"` | The whole calendar day in Germany: a start is 00:00:00, an end is 23:59:59 |
| `"2026-12-31T23:59:59+01:00"` | Exactly this moment. The offset or `Z` is required |
| `Date` | Exactly this moment |
| `1798757999` | Unix seconds. Milliseconds are rejected |

sevdesk compares to the second, and vouchers are dated midnight German time. `new Date("2026-12-01")` is midnight UTC, so it is one hour too late for vouchers of that day. Use the string form for whole days.

### DATEV jobs

DATEV exports run as a job. `examples/14-remaining-curated.ts` contains the complete flow.

1. Check `exports.getConfig(sevClientId)`. The ID is in the `sevClient` field of your records. If `accountantNumber` or `accountantClientNumber` is empty, set both with `exports.updateConfig`. Otherwise the job fails with status 500 and `Call to a member function getIso() on null`.
2. Start the job once with `exports.datevCsv` or `exports.datevXml`. `data` is the job ID. The SDK never repeats this call, because each one creates another job.
3. Optionally read the progress with `exports.downloadHash(jobId)` and `exports.progress(progressHash)`. `current` runs from 0 to 100. Stop if `failure` is `true`, and set a time limit, because a job can stall on the server.
4. Read the link with `exports.jobDownloadInfo(jobId)`. Until the file is ready, sevdesk answers with 404, which raises `SevdeskNotFoundError`.

The link points to a storage server outside the sevdesk API. Load it with a separate HTTP client so that your API token is not sent there.

The [sevdesk OpenAPI](https://api.sevdesk.de/openapi.yaml) documents GET for both job routes. In `operationCatalog` from `npmsevdesk/raw` they have `method: "POST"` and `documentedMethod: "GET"`. To compare the catalog with the OpenAPI file, use `documentedMethod ?? method`. The entry for the discontinued `datevCSV` route has `removed: true`.

## Receipt files

`vouchers.downloadDocument(voucherId)` loads the file attached to a voucher, and `documents.download(documentId)` loads a file by its own ID, for example from `voucher.document`. Both return the envelope described above. sevdesk names the file by its hash and sends no MIME type, so `mimeType` is missing. A voucher without a file raises `SevdeskResponseValidationError`.

`documents.list()` does not include receipt files. See `examples/18-documents-and-rules.ts`.

## Booking payments

`vouchers.book`, `invoices.book`, `creditNotes.book` and `payments.book` send `amount` exactly as given. A wrong sign does not cause an error. The document then stays partially paid (status 750) with the wrong `paidAmount`.

| Payment | Sign of `amount` |
| --- | --- |
| With `checkAccountTransaction` | The sign of the transaction. An expense of 119 paid by a transaction of -119 needs `-119` |
| Expense voucher without a transaction, such as cash or a clearing account | Positive |
| Credit note to a customer without a transaction | Negative |

`BookingType.PARTIAL` (`"N"`) works for full, remaining and collective payments. The SDK default is `FULL_PAYMENT`. sevdesk rejects it with 422 and `not bookable with given payment information` if the transaction is larger than the document or a cash payment was already booked. See `bookVoucherFromTransaction` in `examples/19-document-actions.ts`.

## Tax rules for vouchers

Vouchers accept rules that the OpenAPI does not document for them. All of them allow only 0 %. sevdesk accepted every direction in this table in live checks.

| Rule | sevdesk name | Constant | Revenue voucher | Expense voucher |
| --- | --- | --- | --- | --- |
| 15 | `NICHT_STEUERBAR_TAX` | `NON_TAXABLE_TAX` | Yes | No |
| 16 | `NICHT_STEUERBAR_EXPENSE` | `NON_TAXABLE_EXPENSE` | Yes | Yes |
| 21 | `REV_CHARGE_13B_1_USTG` | `REVERSE_CHARGE_18B` | Yes | No |
| 22 | `NICHT_STEUERBAR_REVENUE` | `NON_TAXABLE_REVENUE` | Yes | Yes |

Use the constants of `VoucherSalesTaxRule` with `taxes.manual.voucherRevenue` and those of `ExpenseTaxRule` with `taxes.manual.expense`. For rule 21 you can also resolve `taxes.revenue.euB2bService()`. Rules 15, 16 and 22 are not available for invoices, orders and credit notes.

The SDK checks only the direction and the rate. Which rule an account allows depends on the account. For example, account 1370 in SKR04 accepts rules 16 and 22 in both directions, while 4336 accepts only rule 21. Call `client.taxes.checkVoucherCompatibility()` before you create the voucher.

- **Rule 10** (`NON_DEDUCTIBLE_EXPENSE`) is rejected with 422 in a tenant with regular taxation.
- **Rules 8, 12, 13 and 14** allow only 0 %. For rule 8 the OpenAPI also documents 7 % and 19 %, but sevdesk rejects both with 422. The SDK does not block these rates.

## Tax rules for credit notes

In bookkeeping system 2.0, `bookingCategory` decides which tax rules sevdesk accepts. The SDK checks this before it sends the credit note.

| `bookingCategory` | Tax rules | Pass as `tax` |
| --- | --- | --- |
| `PROVISION` (default), `ROYALTY_ASSIGNED`, `ROYALTY_UNASSIGNED` | 9 with 0, 7 or 19 %. 10, 12, 13 and 14 with 0 % | `taxes.manual.expense` with `CreditNoteExpenseTaxRule`, or a resolved `taxes.expense` preset |
| `UNDERACHIEVEMENT` with `refSrcInvoice` | The sales rule of the corrected invoice | `taxes.manual.sales`, or a resolved `taxes.revenue` preset |

Set `deliveryDate` as well. sevdesk rejects a credit note without it with 422 and `Must set deliveryDate`.

### Correcting an invoice

Pass the invoice as a reference and repeat its delivery period.

```ts
import { CreditNoteBookingCategory, refs, toUnixTimestamp } from "npmsevdesk";

const created = await client.creditNotes.create({
  creditNote: {
    creditNoteDate: "2026-12-14",
    bookingCategory: CreditNoteBookingCategory.UNDERACHIEVEMENT,
    refSrcInvoice: refs.invoice(invoiceId),
    deliveryDate: "2026-11-07",
    deliveryDateUntil: toUnixTimestamp(new Date("2026-12-06T12:00:00Z")),
    contact: refs.contact(contactId),
    contactPerson: refs.sevUser(userId),
    currency: "EUR",
    tax
  },
  positions
});
```

- **Reference.** Use `refs.invoice(id)`. sevdesk rejects a plain number with 400 and `refSrcInvoice expected array with 'id' and 'objectName'`. The SDK still sends a number unchanged for compatibility.
- **Delivery period.** If the invoice has `deliveryDateUntil`, the credit note needs it too. Otherwise sevdesk answers with 422 and code 462.
- **Formats.** Both dates accept Unix seconds, `YYYY-MM-DD`, `DD.MM.YYYY` or an RFC 3339 timestamp. The SDK sends them unchanged. A date without a time is stored as midnight in Germany.

## Writes

Creating, sending, booking, deleting, and similar calls change sevdesk. Draft changes check the requested ID and document status. `creditNotes.sendByPrinting(id, { confirm: true })` changes the send state and returns a PDF. Use `creditNotes.getPdf(id)` to download a copy without marking it as sent. Use a disposable tenant for experiments.

After `create`, `result.data.positions` is also empty when sevdesk returns no usable position list. The document was still saved, so check `result.objects` instead of creating it again.

Invoice finalization and contact create are multi-request workflows, not transactions.

- **Unknown fields.** Curated `update` methods reject fields they do not support with `SevdeskConfigurationError` before any request. Use the raw operation to change other fields.
- **Reminder days.** `reminders.checkEligibility` and `reminders.create` count German calendar days, also across daylight saving changes. An invoice is not overdue on its due date, only from the next day. `dueAt` and `checkedAt` hold the German day as midnight UTC, so read them with `toISOString().slice(0, 10)`.
- **Marking as sent locks the document.** `invoices.markAsSent` and `creditNotes.markAsSent` also enshrine it. After that, `resetToDraft` fails with 422 and `Already enshrined by object`, so the SDK can no longer edit or delete the document. `book` and `resetToOpen` still work on enshrined invoices and vouchers.
- **Order totals.** `orderPositions.update` changes the position but not the totals of the order. sevdesk recalculates them only with the next `orders.update`.

## Examples

Copy-paste programs live in `examples/`. They compile against the public package API.

- `01-client-and-enums.ts` — client setup and semantic enums
- `03-create-and-finalize-invoice.ts` — draft, send, book
- `05-exact-lookups.ts` — customer number, IBAN, part, country
- `08-tax-resolution-and-json.ts` — sale tax plans
- `12-tenant-identifiers.ts` — custom numbers vs `"RE"`, e-invoice reference, mail, and credit-note flag
- `13-sequences-users-and-dates.ts` — next numbers, users, dates, invoice positions
- `14-remaining-curated.ts` — check accounts, transactions, tags, text templates, exports, reports, DATEV jobs
- `15-cost-centres.ts` — list, exact lookup, assignment and cost centre management
- `16-contact-api.ts` — custom field searches and definitions, accounting details and contact lists
- `17-positions.ts` — positions, order discounts, related objects and draft position changes
- `18-documents-and-rules.ts` — document filters, receipt files and private transaction rules
- `19-document-actions.ts` — partial payments, credit note printing, draft deletion and booking a voucher with its bank transaction
- `20-voucher-position-assets.ts` — asset flags, all position pages and bookkeeping 1.0/2.0 account guidance
- `21-company-countries-and-letters.ts` — own company, countries, payment methods, letters and a credit note for an invoice

## Requirements

Node.js 26 or newer. CI tests Node.js 26.0.0 and the latest Node.js 26 release.
Axios is the only runtime dependency.
