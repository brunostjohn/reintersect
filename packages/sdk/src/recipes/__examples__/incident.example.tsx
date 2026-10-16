import { createReintersectApp } from "@reintersect/sdk/app";
import { incident } from "@reintersect/sdk/recipes";

export const Incident = incident({ type: "incident", title: "Incident" });

export const app = createReintersectApp({ name: "Incidents" }).addBlock(Incident);

export const checkoutOutage = Incident.insert({
  title: "Checkout errors",
  severity: "sev1",
  summary: "Card payments fail for some customers",
  commander: "Ada",
  channelUrl: "https://chat.example.com/incident-12",
});
