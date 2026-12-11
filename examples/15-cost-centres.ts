import { createSevdeskClient, refs, type SevdeskClient, type SevdeskIdInput } from "npmsevdesk";

const apiToken = process.env.SEVDESK_API_TOKEN;
if (!apiToken) throw new Error("Set SEVDESK_API_TOKEN before running this example.");
const client = createSevdeskClient({ apiToken });

try {
  const page = await client.costCentres.list({ limit: 50, countAll: true });
  console.log("Cost centres on this page", page.pagination.returned);

  // Keep the number as text so leading zeros survive the exact lookup.
  const number = process.env.SEVDESK_COST_CENTRE_NUMBER;
  if (number) {
    const match = await client.lookup.costCentre({ number });

    // Use the matched ID to filter invoices for this cost centre.
    const costCentre = refs.costCentre(Number(match.data.id));
    const invoices = await client.invoices.list({ costCentre, limit: 25 });
    console.log("Matching invoices on this page", invoices.pagination.returned);
  }
} finally {
  client.dispose();
}

// Call these helpers separately with an active client to make changes.
export async function assignDraftVoucher(
  sdk: SevdeskClient,
  voucherId: SevdeskIdInput,
  centreId: SevdeskIdInput
) {
  return sdk.vouchers.update(voucherId, { costCentre: refs.costCentre(centreId) });
}

export async function registerCentre(sdk: SevdeskClient, number: string, name: string) {
  return sdk.costCentres.create({ number, name });
}

export async function renameCentre(sdk: SevdeskClient, centreId: SevdeskIdInput, name: string) {
  return sdk.costCentres.update(centreId, { name });
}

export async function removeCentre(
  sdk: SevdeskClient,
  centreId: SevdeskIdInput,
  confirmation: { confirm: true }
) {
  return sdk.costCentres.delete(centreId, confirmation);
}
