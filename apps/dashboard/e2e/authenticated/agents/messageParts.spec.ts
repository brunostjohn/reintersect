import { expect, type Page } from "@playwright/test";
import { AGENT_KITCHEN_SINK_MANIFEST } from "@reintersect/database/agentFixtures";
import { seededTest as test } from "$e2e/fixtures";
import { agentTurnRows, openAgentChain } from "$e2e/fixtures/agentTurns";
import {
  AGENT_KITCHEN_SINK_URL,
  expectNoBoundary,
  interceptPicsum,
  settleSurface,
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
  await expect(page.locator("[data-permalink-target]")).toHaveAttribute(
    "data-vrow-key",
    variant.id,
  );

  return agentTurnRows(page, variant.id);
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

  const reasoningTurn = await openVariant(adminPage, firstAssistantVariant("reasoning"));
  await expect(adminPage).toHaveTitle(titlePattern("Agent render kitchen sink"));
  await expect(reasoningTurn.getByText("Reasoning shape").first()).toBeVisible();
  const reasoningChain = await openAgentChain(reasoningTurn);
  await expect(reasoningChain.locator("[data-part-activity]").first()).toBeVisible();
  await expect(reasoningChain.locator("[data-activity-icon]").first()).toBeVisible();

  for (const { group, anchor } of ACTIVITY_GROUPS) {
    const turn = await openVariant(adminPage, firstAssistantVariant(group));

    await expect(turn.getByText(anchor).first()).toBeVisible();
    const chain = await openAgentChain(turn);
    await expect(chain.locator("[data-activity-icon]").first()).toBeVisible();
  }

  const failedTurn = await openVariant(adminPage, firstAssistantVariant("error"));
  await expect(failedTurn.getByTestId("agent-error-card")).toBeVisible();

  const recoveredTurn = await openVariant(
    adminPage,
    findVariant(
      "recovered error",
      (variant) => variant.group === "error" && variant.name.endsWith(".recovered"),
    ),
  );
  await expect(recoveredTurn.getByTestId("agent-error-recovered")).toBeVisible();
  await expect(recoveredTurn.getByTestId("agent-error-recovered")).toContainText("Recovered.");

  const markdownTurn = await openVariant(
    adminPage,
    findVariant(
      "markdown code",
      (variant) => variant.group === "markdown" && variant.name.includes("code"),
    ),
  );
  await expect(markdownTurn.locator("pre").first()).toBeVisible();

  await expectNoBoundary(adminPage);
});
