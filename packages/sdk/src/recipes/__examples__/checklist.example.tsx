import { createReintersectApp } from "@reintersect/sdk/app";
import { checklist } from "@reintersect/sdk/recipes";

export const LaunchChecklist = checklist({ type: "launch-checklist", title: "Launch checklist" });

export const app = createReintersectApp({ name: "Launches" }).addBlock(LaunchChecklist);

export const launchDay = LaunchChecklist.insert({
  title: "Launch day",
  items: [
    { id: "docs", label: "Docs published" },
    { id: "blog", label: "Blog post scheduled" },
    { id: "support", label: "Support briefed" },
  ],
});
