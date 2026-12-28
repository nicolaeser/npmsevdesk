# Public SDK surface

Load this when adopting the package or choosing between curated, lookup, tax, and raw calls.

## Layers

- `createSevdeskClient({ apiToken })` is transport-only. Status and enum maps are not constructor
  configuration.
- `src/client/sevdesk-client.ts` registers the curated modules directly and under
  `client.bundles`. Both surfaces share instances. Public bundle exports live in
  `src/bundles/index.ts`.
- `client.lookup` resolves exact contact customer numbers, check-account IBAN/names, part
  numbers/names, countries and cost centres. Only `find*` allows zero matches. Duplicates
  always fail. `lookup.part` normalizes numeric string IDs to safe integers and preserves the
  original page evidence. See `src/lookup/lookup.ts` and `test/lookup.test.ts`.
- `client.countries` reads sevdesk's live country list, which `lookup.country` rejects
  ([reason](known-limitations.md)). `getTable()` returns `codeById`, `idByCode` and
  `ambiguousCodes`, `getByCode(code)` returns one row, and `list()` returns pages with an upper-case
  `code` or `null`. For a repeated code only the single row whose `nameEn` equals the English
  `Intl.DisplayNames` name counts. Otherwise only that country is refused. See
  `src/bundles/countries.ts` and `test/countries-company.test.ts`.
- `client.company.get()` reads the `SevClient` of the token and returns `smallSettlement`,
  `showNet` and `printDeliveryDate` as booleans, or omits an unrecognized value.
  `client.paymentMethods.list()` returns the IDs for `refs.paymentMethod(id)`. See
  `examples/21-company-countries-and-letters.ts`.
- `invoices`, `creditNotes` and `orders` have `sendByPost(id, { confirm: true })` and
  `listLetterJobs(id)`. Retry and evidence rules belong to
  [sevdesk integration safety](../instructions/sevdesk-integration-safety.md).
- `creditNotes.create` takes `refSrcInvoice: refs.invoice(id)`, `deliveryDate` and
  `deliveryDateUntil` and sends both dates unchanged. A numeric `refSrcInvoice` keeps its wire form
  for compatibility although sevdesk rejects it. See `test/credit-note-source.test.ts`.
- `client.costCentres` manages master data. Use `get(id)` or `lookup.costCentre` with exactly
  one of `id`, `number` or `name`. Both return lookup results with all pages. Use
  `refs.costCentre(id)` for invoice, credit-note and voucher list filters, Factory payloads
  and draft changes. See `examples/15-cost-centres.ts` and the
  [wire contract limitations](known-limitations.md).
- Contact lists, field settings and bookkeeping details are nested under
  `contacts.addresses`, `communicationWays`, `customFields.settings` and `accounting`.
  `contacts.listByCustomFieldValue` can match multiple contacts. Address and custom field
  lists are tenant-wide even when they embed a contact. Changes to debtor and creditor
  numbers can affect DATEV exports. See `examples/16-contact-api.ts`.
- `orders.listPositions`, `listDiscounts` and `listRelatedObjects` use the order ID.
  With `includeItself`, related objects can include the order itself. All three can receive
  `total: null` with `countAll`, like `invoices.listPositions`. `orders.listPositions` ignores
  `limit` and `offset`, so `paginate` rejects its repeated rows. `orderPositions` manages
  individual positions and accepts an optional order filter on `list`, which counts and pages
  correctly. Use it to read all positions of an order.
  `creditNotes.listPositions` and `vouchers.listPositions` allow an optional parent ID.
  The curated credit note filter sends `creditNote[objectName]=CreditNote` to match the
  parent reference. The embed name stays `creditNote`. Raw queries preserve caller values.
  See `src/bundles/credit-notes.ts`, `examples/17-positions.ts` and `test/positions-api.test.ts`.
- `vouchers.listPositions` and `vouchers.create` return position `isAsset` and `net` as booleans
  in `result.data` when sevdesk sends a boolean, 1/0 or their string forms. An unrecognized
  `isAsset` is omitted and an unrecognized `net` stays as sent. Through 0.5.0 both kept their
  wire form, so comparisons with `"1"` or `"0"` must change to `true` or `false`. For wire rows,
  use `readVoucherPositionAsset(row)`, which returns `undefined` when the flag is missing or
  unrecognized, or when `objectName` names another model. `Boolean(row.isAsset)` is wrong
  because `"false"` is truthy.
- `matchVoucherPositionGuidance(position, guidance)` compares the bookkeeping 2.0
  `accountDatev.id` with `taxes.listGuidance` data and sends no request. Only a unique match
  returns `guidance`. Otherwise `reason` is `NO_ACCOUNT_DATEV`, `INVALID_ACCOUNT_DATEV`,
  `ACCOUNT_NOT_FOUND` or `ACCOUNT_AMBIGUOUS`. It does not check direction, tax rule or rate.
  Use `taxes.checkVoucherCompatibility` for that.
- `vouchers.listAccountingTypes` lists the bookkeeping 1.0 accounts that position
  `accountingType` references point to. For assets and accounts in both bookkeeping systems, see
  `examples/20-voucher-position-assets.ts`, `test/positions-api.test.ts` and the
  [asset and accounting type limitations](known-limitations.md).
- `documents.list` supports a contact filter. `privateTransactionRules` exposes list,
  create and confirmed deletion. Each supplied field must match a case-sensitive substring
  of the imported transaction. See the vendor OpenAPI `PrivateTransactionRule` description
  and `examples/18-documents-and-rules.ts`.
- Official type codes such as `InvoiceType.NORMAL` (`"RE"`) are document classes.
  Tenant invoice numbers and headings can be `INV-…` without changing that code.
  See [tenant identifiers](tenant-identifiers.md).
- E-invoice references use `einvoiceReference` (`EInvoiceReferenceType`, e.g.
  `PURCHASE_ORDER` = `"BT-13"`) for the type and `customerInternalNote` for the number. A type
  other than `CUSTOM` requires `propertyIsEInvoice: true` and a non-empty note. Factory create
  and `invoices.update()` accept the reference. An update merges the flag and note from the
  loaded draft when the patch omits them, and sends only fields the caller set.
  `propertyEInvoiceMail` is the recipient address on invoice and credit-note create and update;
  `null` clears it. Credit-note create and update also accept `propertyIsEInvoice`. Reads keep
  the wire values, and invoices expose `semantic.einvoiceReference`. `einvoiceReference` and
  `propertyEInvoiceMail` are not in the vendor OpenAPI, and live persistence is unverified. See
  [known limitations](known-limitations.md).
- `client.taxes` resolves German sale plans, quotes priced lines, checks voucher compatibility, and
  can fetch experimental country rates. Prefer `resolveSale()` / `quoteSale()` over
  `resolveDigitalService()`.
- `client.raw.<resource>.<operationId>({ path, query, body, headers, extraQuery, options })` is the
  generated OpenAPI surface. Do not flatten the envelope.
- `client.request()` is only for an endpoint that is not generated.

## Naming

Use `list`, `get`, and `create` for the module resource; an explicit verb for one state change;
a workflow name only for multi-request choreography. Canonical compounds include
`contacts.create`, `invoices.createAndFinalize`, `book`, `sendByEmail`, `markAsSent`,
`vouchers.uploadAttachment`, and `reminders.checkEligibility` / `getLastForInvoice` / `create`.

Removed prerelease aliases such as `createFullContact`, `createAndFinaliseInvoice`, `bookInvoice`,
`uploadFile`, `preflight`, and `createReminder` must not be reintroduced.

`exports.legacyDatevCsv` remains only for source compatibility. sevdesk removed its route and
answers with 404. Use `exports.datevCsv`. The catalog in `src/client/operations.ts` flags that
operation as `removed` and the retired invoice `updateStatus` path as `deprecated`. Use the
specific delivery, booking or reset operation. There is no `reports.creditNotes` endpoint.

## Calendar days and update fields

- sevdesk dates mean German calendar days. `germanCalendarDay` in `src/utils/date.ts` owns the
  conversion for reminders, `formatSevdeskDate`, `checkAccounts.balanceAt` and sequence numbers.
  Neither UTC fields nor the machine time zone may be used for a sevdesk date. The tax modules are
  the exception: a `Date` as `effectiveDate` uses UTC, as the taxation Instruction requires.
- Reminder `dueAt` and `checkedAt` hold the German day as midnight UTC.
- Curated updates that select fields must call `assertKnownFields` or `assertOnlyKeys` before the
  first request, so that no field is dropped silently. The key lists are checked by the compiler.

See `test/german-calendar.test.ts` and `test/invoice-address-and-unknown-fields.test.ts`.

## Exports, reports and receipt files

- `src/bundles/export-queries.ts` converts all export and report date filters to Unix seconds with
  `toRangeTimestamp`. sevdesk answers other formats with 200 and an empty list. It compares to the
  second, includes the start and excludes the end. Dates without a time mean the German calendar
  day. DATEV jobs use the same conversion.
- Curated exports and reports request bytes through `fileRequestOptions`. `parseFileResponse` in
  `src/utils/files.ts` turns a bare attachment into the documented JSON envelope, so `objects`,
  `json` and `raw.data` match their types. The headers keep the original content type. Raw calls
  still decode bare files as text. `voucherZip` and `invoiceZip` must always send `download=true`.
- `vouchers.downloadDocument` and `documents.download` load one receipt file. `documents.list`
  does not contain receipt files.
- `exports.getConfig` shows whether the accountant and client numbers required for DATEV are set.
  `jobDownloadInfo` raises `SevdeskNotFoundError` until the job is finished.
- Booking methods never change `amount`. With a linked transaction it needs the sign of that
  transaction, and a customer credit note is negative. A wrong sign ends in status 750 without an
  error.

See `test/exports-files.test.ts`, `test/booking-and-tax-rules.test.ts` and
`examples/14-remaining-curated.ts`.

## Document output

`invoices.render()` is a write. Since 7 April 2026 it always returns the full PDF on
`data.pdf` with `data.kind: "pdf"`. Curated calls do not send `getAsPdf` and do not expose page
images. Layout updates also omit `getAsPdf`. Raw render types still follow the checked-in OpenAPI
oneOf; see [known limitations](known-limitations.md). `invoices.getPdf()` remains the separate
download endpoint. The `getPdf()` methods for invoices, credit notes and orders must not send
`download`: when it is present, even as `false`, sevdesk returns the bare PDF instead of the JSON
envelope, and raw calls decode it as unusable text. The curated `download` option only decides
whether missing content is an error. See `test/document-output.test.ts`.
`creditNotes.sendByPrinting` changes the send state and returns a PDF.
It sends `PRN` to `sendByWithRender`. The print code for `markAsSent` is `VPR`.
Use `creditNotes.getPdf()` for a download without a send-state change.
`invoices.isPartiallyPaid` returns `false` for both unpaid and fully paid invoices.
See `examples/19-document-actions.ts` and `test/credit-invoice-actions.test.ts`.

## Results

Curated `result.data` is normalized after identity/status/code boundary checks. `objects`, `json`,
and credential-safe `raw` stay wire-shaped. Status is `{ status, statusCode, statusKnown }`. Other
coded fields live under `semantic.<field>.{ name, code, known }`. Curated lists require
`pagination`.

`create` on `invoices`, `orders`, `vouchers` and `creditNotes` returns the saved document even when
sevdesk sends no usable position list. `result.data.positions` is then `[]`, so check
`result.objects` before concluding that no positions were saved. Through 0.5.0 a `null` list raised
`SevdeskResponseValidationError` after the save. That error can still occur when the returned
document itself is missing or invalid. It does not prove that nothing was saved, so look the
document up before creating it again. See `test/workflows.test.ts`.

## Examples

Compile-checked programs in `examples/` are the public usage source. Change a public pattern only
together with its example.

Implementation ownership remains in `src/`. Mandatory rules remain in the Instructions.
