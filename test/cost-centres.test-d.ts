import { expectRejectedCall } from "./type-assertions.js";
import {
  type CostCentresBundle,
  type CostCentreLookupResult,
  type SevdeskClient,
  type SevdeskCostCentre,
  refs
} from "../src/index.js";

async function costCentreContracts(client: SevdeskClient) {
  const module: CostCentresBundle = client.bundles.costCentres;
  const page = await module.list();
  const count: number = page.pagination.returned;
  const centre: SevdeskCostCentre = (await module.get("5")).data;
  const found: CostCentreLookupResult = await client.lookup.costCentre({ number: "0007" });
  const optional: CostCentreLookupResult | undefined = await client.lookup.findCostCentre({ name: "Team" });
  void [count, centre, found, optional];
  await module.create({ name: "Sales", number: "010" });
  await module.update(12, { color: "#4477aa" });
  await module.delete(12, { confirm: true });
  const costCentre = refs.costCentre(12);
  await client.invoices.update(1, { costCentre });
  await client.vouchers.update(2, { costCentre });
  await client.creditNotes.update(3, { costCentre });
  expectRejectedCall(client.lookup.costCentre, { name: "Sales", number: "010" });
  expectRejectedCall(module.get, "Sales");
  expectRejectedCall(module.create, { number: 10, name: "Sales" });
  expectRejectedCall(module.update, 12, {});
  expectRejectedCall(module.delete, 12);
  expectRejectedCall(client.vouchers.update, 2, { costCentre: refs.contact(5) });
  expectRejectedCall(module.list, { embed: ["anything"] });
}
void costCentreContracts;
