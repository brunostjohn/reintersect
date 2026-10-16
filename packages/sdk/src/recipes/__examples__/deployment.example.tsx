import { createReintersectApp, defineMessageAction } from "@reintersect/sdk/app";
import { deployment } from "@reintersect/sdk/recipes";

export const Deploy = deployment({ type: "deploy", title: "Deployment" });

export const productionDeploy = Deploy.insert({
  service: "api",
  environment: "production",
  version: "v2.4.0",
  url: "https://api.example.com",
  logsUrl: "https://ci.example.com/runs/1842",
});

export const RecordProgress = defineMessageAction(
  "record-progress",
  { label: "Record progress", scopes: ["blocks:write"], blocks: { Deploy } },
  ({ message, reintersect, waitUntil }) => {
    waitUntil(
      reintersect.blocks.update(Deploy, message.text, {
        state: {
          status: "running",
          steps: [
            { label: "Build", state: "success" },
            { label: "Migrate", state: "running" },
            { label: "Release", state: "queued" },
          ],
        },
      }),
    );
    return { notice: "Progress recorded" };
  },
);

export const app = createReintersectApp({ name: "Deploys" })
  .addBlock(Deploy)
  .addMessageAction(RecordProgress);
