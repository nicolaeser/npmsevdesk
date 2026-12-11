import { expectTypeOf } from "vitest";
import { expectRejectedCall } from "./type-assertions.js";
import { buildDeliveryPayload, buildInvoicePayload } from "../src/bundles/builders.js";
import type { InvoiceTypeInput } from "../src/enums/domain-enums.js";
import {
  rawEmbed,
  type ContactEmbedInput,
  type InvoiceEmbedInput,
  type InvoicePositionEmbedInput
} from "../src/bundles/embed.js";
import type {
  ContactCreatePayload,
  ContactFactoryPayload,
  InvoiceFactoryPayload,
  MarkSentDeliveryPayload
} from "../src/bundles/payload-types.js";
import type { ContactListOptions } from "../src/bundles/types.js";
import type { InvoiceListResult } from "../src/domain/results.js";
import { taxes } from "../src/taxes/presets.js";
import { refs } from "../src/types/references.js";
import type { SafeSevdeskReference, SevdeskId, SevdeskReference } from "../src/types/references.js";
import type { PaginationMetadata } from "../src/types/result.js";

const safeContact: SafeSevdeskReference<"Contact"> = refs.contact("42");
const safeId: SevdeskId = safeContact.id;
void safeId;

const compatibleReference: SevdeskReference<"Contact"> = {
  id: "42",
  objectName: "Contact"
};
void compatibleReference;

expectTypeOf<42>().not.toExtend<SevdeskId>();

expectRejectedCall(refs.contact, "abc");

const contactEmbed: ContactEmbedInput = "parent.category";
const futureContactEmbed: ContactEmbedInput = rawEmbed("future.contactRelation");
const invoiceEmbed: InvoiceEmbedInput = "contact.parent";
const positionEmbed: InvoicePositionEmbedInput = "unity";
void contactEmbed;
void futureContactEmbed;
void invoiceEmbed;
void positionEmbed;

expectTypeOf<"future.contactRelation">().not.toExtend<ContactEmbedInput>();

const typedListEmbed: ContactListOptions = { embed: ["parent.category"] };
const escapedListEmbed: ContactListOptions = {
  embed: [rawEmbed("future.contactRelation")]
};
void typedListEmbed;
void escapedListEmbed;

const accidentalListEmbed = { embed: ["future.contactRelation"] } as const;
expectTypeOf(accidentalListEmbed).not.toExtend<ContactListOptions>();

declare const contactPayload: ContactCreatePayload;
const contactFactoryPayload: ContactFactoryPayload = contactPayload;
void contactFactoryPayload;

const factoryPayload: InvoiceFactoryPayload = buildInvoicePayload({
  invoice: {
    invoiceDate: "2026-07-30",
    contact: refs.contact(1),
    contactPerson: refs.sevUser(2),
    currency: "EUR",
    tax: taxes.manual.sales({ bookkeepingSystem: "2.0", taxRule: "standard_taxable" })
  },
  positions: [{ quantity: 1, price: 10, taxRate: 19, unity: refs.unity(1) }]
});
void factoryPayload;

const markedSent: MarkSentDeliveryPayload<"VM"> = buildDeliveryPayload({
  channel: "mark-sent",
  sendType: "email"
});
void markedSent;

declare const listResult: InvoiceListResult;
const mandatoryPagination: PaginationMetadata = listResult.pagination;

const tenantInvoiceNumber: string = "INV-2024-0001";
const tenantCustomerNumber: string = "CUST-42";
void tenantInvoiceNumber;
void tenantCustomerNumber;

expectTypeOf<"INV">().not.toExtend<InvoiceTypeInput>();
const mandatoryOffset: number = listResult.pagination.offset;
void mandatoryPagination;
void mandatoryOffset;
