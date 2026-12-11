import { expectRejectedCall } from "./type-assertions.js";
import type { LayoutBundle } from "../src/bundles/layout.js";

declare const layout: LayoutBundle;

expectRejectedCall(layout.setInvoiceLayout, 1, {});

expectRejectedCall(layout.setInvoiceLayout, 1, { language: "it_IT" });

expectRejectedCall(layout.setInvoiceLayout, 1, { payPal: "enabled" });

expectRejectedCall(layout.findTemplate, { type: "Invoice" });
