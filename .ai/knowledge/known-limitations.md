# Known limitations

This document applies when planning package validation, dependency, or release work, relying on
published repository context, using low-level VAT-ID evidence, voucher and credit note tax rules,
reminder balances, sending documents, order totals, cost centre contracts, e-invoice reference
types, voucher asset flags or accounting types, export and DATEV routes, or reading document
render responses, country lookups, letters by post, or credit notes that reference an invoice.
These are verified current gaps, not approved conventions; the cited sources must be checked again
before acting. An entry must be removed when its underlying gap is closed.

## Declared Node range exceeds the CI matrix

The engine range `>=26.0.0` declares compatibility with future Node majors. CI tests the 26.0.0
floor and the current Node 26 release. Later majors are not covered by
repository CI. Evidence: `package.json`, `.github/workflows/ci.yml`, and
`.github/scripts/verify-release.mjs`.

## No test-coverage or Markdown-link gate

The package scripts and CI have no code-coverage threshold and no repository Markdown-link
checker. Broken links and unexercised branches therefore require separate review. Evidence:
`package.json#scripts` and `.github/workflows/ci.yml`.

## Same version is not rebuilt or retagged between channels

A published npm version can be published only once. `dev/<topic>` branches are not a publish
channel. `development` stamps `YYYY.M.D-vdev.<sha7>` from the commit date and the first 7 SHA
characters, then publishes that prerelease with dist-tag `dev`. The version does not keep the
`package.json` release number. Month and day are unpadded because SemVer forbids leading zeros,
and an all-digit SHA is prefixed with `s` for the same reason. Use the complete prerelease version
to pin a development build. `main` publishes the stable
`package.json` version as `latest`. `latest` is not moved onto a version first published as `dev`.
Evidence: `.github/scripts/channel-version.mjs`, `.github/scripts/resolve-publish.mjs`, and
`.github/workflows/publish.yml`.

## Release audit and tarball checks are partial

The publish workflow audits production dependencies only, although TypeScript, tsup, Vite, Vitest,
and other development dependencies execute in build or validation. It prints
`npm pack --dry-run` output for inspection, but no gate asserts the complete archive allowlist;
`verify-release` only requires selected entries in `package.json#files`. Evidence:
`package.json`, `.github/scripts/verify-release.mjs`, and `.github/workflows/publish.yml`.

## Official OpenAPI is incomplete

The vendor document lists 154 operations and omits pagination query parameters
on many list endpoints plus schemas such as `Model_StaticCountryResponse`.
The checked-in raw layer also exposes routes outside the vendor path list.
The vendor migration notes announce removal of `/Invoice/{invoiceId}/changeStatus`.
`src/client/operations.ts` marks `updateStatus` deprecated while preserving its raw signature.
Evidence includes [the vendor YAML](https://api.sevdesk.de/openapi.yaml), `src/resources`
and `test/legacy-operations.test.ts`.

The vendor YAML documents GET for `createDatevCsvZipExportJob` and `createDatevXmlZipExportJob`,
but sevdesk accepts only POST. `src/client/operation-catalog.ts` and `paths` keep the documented
method. `src/client/operations.ts` sets `method: "POST"` with `documentedMethod: "GET"`. An OpenAPI
comparison must use `documentedMethod ?? method`, and `test/exports-files.test.ts` pins every
deviation. The YAML also omits the `view` parameter that `/Report/voucherlist` requires. Curated
reports send it, and raw calls must pass it in `extraQuery`.
`getExportConfig`, `voucherDownloadDocument` and `downloadDocument` are not in the YAML. Neither are
`getStaticCountries`, `getPaymentMethods`, `getSevClient` and the `getLetterJobs` and `sendViaPost`
operations of invoices, credit notes and orders.

## Strict country lookup fails on live tenants

`/StaticCountry` returned the same 254 rows in every checked tenant. One has the code `unknown`, `GB`
has three rows (IDs 9, 74 and 77) and `AE` has two (44 and 67). `lookup.country` and
`lookup.findCountry` therefore raise `SevdeskConfigurationError` for every code, and so do
`taxes.resolveSale` and `quoteSale` when they look up an OSS destination themselves. Their behavior
is unchanged for compatibility. Use `countries.getByCode` and pass its row as `destinationCountry`.
Evidence: `src/lookup/lookup.ts`, `src/taxes/sale/determine.ts`, `src/taxes/taxes.ts` and
`test/countries-company.test.ts`.

## Letters by post are unverified

No `sendViaPost` request has been sent to sevdesk, and live `getLetterJobs` reads returned only
`{ "objects": [] }`. The array, single-object and `null` forms, the letter job field names and the
effect on the document status are therefore unconfirmed. All job fields except `id` and `objectName`
are typed as `unknown`. Evidence: `src/bundles/letter-jobs.ts` and `test/letter-jobs.test.ts`.

## Credit note source is documented with the wrong type

The vendor YAML types `refSrcInvoice` as an integer, but sevdesk rejects integers with 400 and accepts
only `{ id, objectName }`. Without `deliveryDate` it answers 422 with code 460, and with 462 when the
invoice has `deliveryDateUntil` but the credit note does not. Live drafts accepted Unix seconds,
`YYYY-MM-DD`, `DD.MM.YYYY` and RFC 3339 for both dates. The raw request type still follows the YAML.
The object form of `refSrcVoucher` has not been checked. Evidence: `src/bundles/builders.ts` and
`test/credit-note-source.test.ts`.

## Voucher tax rules go beyond the OpenAPI

The vendor YAML documents neither rules 15, 16 and 22 nor rule 21 for vouchers. ReceiptGuidance
lists them, and sevdesk accepted open vouchers at 0 % with rules 15, 16, 21 and 22 for revenue and
with rules 16 and 22 for expenses. `VoucherSalesTaxRule` and `ExpenseTaxRule` hold these
directions. Rules 15, 16 and 22 must not be added to `SalesTaxRule`, which mirrors the documented
invoice rules. The account decides which rule is valid, so local checks cover only direction and
rate, and `taxes.checkVoucherCompatibility` covers the account.

The YAML allows 0, 7 and 19 % for rule 8, but sevdesk rejects 7 and 19 % with 422. The SDK follows
the YAML and sends these rates. Evidence: `src/taxes/constants.ts`, `src/taxes/validation.ts` and
`test/booking-and-tax-rules.test.ts`.

## Credit note tax rules depend on the booking category

In bookkeeping system 2.0, sevdesk accepts only expense rules 9 (0, 7 and 19 %), 10, 12, 13 and 14
(0 %) for `PROVISION`, `ROYALTY_ASSIGNED` and `ROYALTY_UNASSIGNED`. Rules 1, 8, 11, 16 and 22 were
rejected with 422. The vendor YAML shows sales rules in its examples and does not mention this.
`CreditNoteExpenseTaxRule` holds the accepted rules. `UNDERACHIEVEMENT` keeps the sales rule of the
invoice. For bookkeeping system 1.0 nothing was measured, so both directions stay allowed.
Evidence: `src/bundles/builders.ts` and `test/credit-note-tax-rules.test.ts`.

## Reminder debit does not contain the invoice balance

`getOpenInvoiceReminderDebit` returned 0 for sent, overdue and unpaid invoices, even after a
reminder existed. `src/bundles/reminders.ts` therefore uses `sumGross` and `paidAmount`. sevdesk
sends `paidAmount: null` for some unpaid invoices, which counts as 0 only while the status is
`OPEN`. The raw operation remains available. Evidence: `test/reminders.test.ts`.

## Sending locks documents, and position updates keep old order totals

`PUT /Invoice/{id}/sendBy` and `PUT /CreditNote/{id}/sendBy` enshrine the document at once.
`resetToDraft` then fails with 422, while `bookAmount` and `resetToOpen` still work on enshrined
invoices and vouchers. A workflow that marks a document as sent cannot be undone by the SDK.
`PUT /OrderPos/{id}` does not change the order totals. Only a later `PUT /Order/{id}` recalculates
them. The vendor YAML documents neither behavior.

## Some export routes can stall on the server

On 2026-12-27, `/Export/voucherListCsv` and `/Export/invoiceCsv` first returned rows within 1.4 to
2.5 seconds. From about 20:04 German time, they sent no byte in three tenants as soon as the range
contained documents, with and without `download=true` and also without the SDK. Empty ranges and
the ZIP and report routes still answered at once.

Since then, DATEV XML jobs and DATEV CSV jobs with `includeDocumentImages` also stopped at 37 to
61 % without `failure`, while CSV jobs without images finished. A finished XML job has therefore
not been observed. Callers must limit how long they poll and must not start another job because
the first one stalls.

## Cost centre contracts outside the current OpenAPI

The vendor describes `costCentre` in invoice, credit-note and voucher prose, but omits
standalone routes. Only some create and update schemas document the reference.
`src/bundles/cost-centres.ts` follows the
[CostCentre API reference](https://github.com/Pommespanzer/sevdesk-php-client/blob/master/docs/Api/CostCentreApi.md)
for collection GET, form-encoded POST and PUT, and per-ID DELETE. `get(id)` resolves the
collection through `src/lookup/lookup.ts`. No GET by ID or server-side name filter is assumed.
`test/cost-centres.test.ts` and `test/builders.test.ts` cover local request and response behavior.
Live availability and persistence of extra fields have not been verified.

## AccountingType is documented only in prose

The vendor voucher description tells bookkeeping 1.0 clients to send GET requests to the
`AccountingType` endpoint, but [the vendor YAML](https://api.sevdesk.de/openapi.yaml) has no path
or response schema for it. `vouchers.listAccountingTypes` therefore uses `client.request()`,
checks only the `id` and `objectName` of each row, and types all other fields as `unknown`.
Live availability, pagination and returned fields have not been verified. Evidence:
`src/bundles/vouchers.ts` and `test/positions-api.test.ts`.

## Asset data is limited to a voucher position flag

The vendor OpenAPI types `isAsset` on voucher positions as a boolean but shows the string `'false'`
as its example, so `src/domain/normalizers.ts` accepts both forms. The document has no GWG
(low-value asset) flag and no operation for an asset register. Its 2.0 notes say that a new voucher
can no longer use an asset booking account without creating an asset, but not how to create one.
The SDK must not derive asset status, depreciation or tax treatment.
Evidence: [the vendor YAML](https://api.sevdesk.de/openapi.yaml) and `test/positions-api.test.ts`.

## E-invoice fields are only partly in the official OpenAPI

`propertyIsEInvoice` is documented on the invoice model and Factory create. It is not documented
on invoice update, invoice responses, or credit notes. `einvoiceReference` (`CUSTOM`, `BT-11`,
`BT-12`, `BT-13`, `BT-14`, `BT-16`, `BT-17`) and `propertyEInvoiceMail` are not in the vendor
OpenAPI. The reference codes mirror the sevdesk web client's selector. The web client labels
`BT-12` "Kontakt", but EN 16931 BT-12 is the contract reference. The number stays in
`customerInternalNote`. The web client resets the reference to `CUSTOM` when e-invoicing is
turned off; this package does not write that reset unless the caller sets `einvoiceReference`.

Curated invoice Factory create and `invoices.update()` accept `einvoiceReference`. A type other
than `CUSTOM` requires `propertyIsEInvoice: true` and a non-empty note, using the patch value or
the loaded draft. Invoice and credit-note create and update accept `propertyEInvoiceMail`;
`null` clears it and a blank address is rejected. Credit-note create and update accept
`propertyIsEInvoice`. Credit notes do not accept `einvoiceReference`. Normalized reads keep the
wire values when sevdesk returns them. Whether the public API saves and returns
`einvoiceReference`, `propertyEInvoiceMail`, and credit-note `propertyIsEInvoice` has not been
confirmed with a live tenant. Evidence: `src/enums/domain-enums.ts`, `src/bundles/builders.ts`,
`src/bundles/invoices.ts`, `src/bundles/credit-notes.ts`, `src/domain/normalizers.ts`, and
`src/types/openapi.ts`.

The vendor YAML mentions `addressStreet`, `addressZip` and `addressCity` only in the prose for
`propertyIsEInvoice`. Live drafts stored them together with `addressName` on create and update, and
`getXml` then returned the XML. `takeDefaultAddress` does not fill them. A new draft without
`invoiceNumber` gets its number only with the first update, and `getXml` needs one. The fields
exist only on curated inputs and on `SevdeskInvoice`, not in the raw types. Evidence:
`src/bundles/internal.ts` and `test/invoice-address-and-unknown-fields.test.ts`.

## Vendor render schema still describes page images

Since 7 April 2026, sevdesk render, `changeParameter`, and `sendByWithRender` responses return the
full PDF and ignore `getAsPdf`. `pages` and `thumbs` are gone
([API News Q1 2026](https://tech.sevdesk.com/api_news/posts/2026_02_breaking_changes_q1_2026/)).
The checked-in OpenAPI oneOf still documents both shapes, and raw types follow that document.
Curated `invoices.render()` and `creditNotes.sendByPrinting()` follow the PDF response.
See `src/types/openapi.ts` and `src/bundles/document-output.ts`.

## Low-level VAT evidence lacks temporal enforcement

High-level `resolveSale()` checks VAT evidence against real time, the effective tax date, maximum
age, and future-date `validUntil`. Low-level `resolveDigitalService()` checks valid status,
non-empty value/provider, parseable `checkedAt`, and an optional country match, but has no
effective-date or age validation. Callers of the low-level helper must establish temporal validity
themselves. Evidence: `src/taxes/sale/determine.ts` and `src/taxes/digital-service.ts`.
