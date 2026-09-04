import { expect, type Locator, type Page } from "@playwright/test";
import { AGENT_KITCHEN_SINK_MANIFEST } from "@reintersect/database/agentFixtures";
import { seededTest as test } from "$e2e/fixtures";
import {
  AGENT_KITCHEN_SINK_URL,
  expectNoBoundary,
  interceptPicsum,
  settleSurface,
  waitForHydratedTarget,
  waitForPermalinkLanding,
} from "$e2e/fixtures/virtualLists";
import { titlePattern } from "./helpers";

type ManifestVariant = (typeof AGENT_KITCHEN_SINK_MANIFEST)[number];

const findVariant = (label: string, matches: (variant: ManifestVariant) => boolean) => {
  const variant = AGENT_KITCHEN_SINK_MANIFEST.find(matches);
  if (!variant) throw new Error(`Kitchen sink manifest has no ${label} variant`);

  return variant;
};

const firstAssistantVariant = (group: ManifestVariant["group"]) =>
  findVariant(group, (variant) => variant.group === group && variant.role === "assistant");

const openVariant = async (page: Page, variant: ManifestVariant) => {
  await page.goto(`${AGENT_KITCHEN_SINK_URL}${variant.permalink}`, { waitUntil: "load" });
  await waitForPermalinkLanding(page);
  await settleSurface(page);

  return waitForHydratedTarget(page);
};

const expandChain = async (target: Locator) => {
  await target.locator('button[aria-expanded="false"]').first().click();
};

const ACTIVITY_GROUPS = [
  { group: "searchTools", anchor: "Tool search in state" },
  { group: "workbench", anchor: "Workbench in state" },
  { group: "multiExecute", anchor: "Multi-execute in state" },
] as const;

test("renders real content for each seeded kitchen sink group", async ({
  adminContext,
  adminPage,
}) => {
  await interceptPicsum(adminContext);

  const reasoningRow = await openVariant(adminPage, firstAssistantVariant("reasoning"));
  await expect(adminPage).toHaveTitle(titlePattern("Agent render kitchen sink"));
  await expect(reasoningRow.getByText("Reasoning shape").first()).toBeVisible();
  await expandChain(reasoningRow);
  await expect(reasoningRow.locator("[data-part-activity]").first()).toBeVisible();
  await expect(reasoningRow.locator("[data-activity-icon]").first()).toBeVisible();

  for (const { group, anchor } of ACTIVITY_GROUPS) {
    const row = await openVariant(adminPage, firstAssistantVariant(group));

    await expect(row.getByText(anchor).first()).toBeVisible();
    await expandChain(row);
    await expect(row.locator("[data-activity-icon]").first()).toBeVisible();
  }

  const failedRow = await openVariant(adminPage, firstAssistantVariant("error"));
  await expect(failedRow.getByTestId("agent-error-card")).toBeVisible();

  const recoveredRow = await openVariant(
    adminPage,
    findVariant(
      "recovered error",
      (variant) => variant.group === "error" && variant.name.endsWith(".recovered"),
    ),
  );
  await expect(recoveredRow.getByTestId("agent-error-recovered")).toBeVisible();
  await expect(recoveredRow.getByTestId("agent-error-recovered")).toContainText("Recovered.");

  const markdownRow = await openVariant(
    adminPage,
    findVariant(
      "markdown code",
      (variant) => variant.group === "markdown" && variant.name.includes("code"),
    ),
  );
  await expect(markdownRow.locator("pre").first()).toBeVisible();

  await expectNoBoundary(adminPage);
});
