import { expect, type Locator, type Page } from "@playwright/test";

const CHAIN_TRIGGER = "button[data-collapsible-trigger]";
const CHAIN_STEPS_LOAD_FAILED = "Couldn't load these steps.";
const CHAIN_APPEARS = { timeout: 30_000 };

export const agentTurnRows = (page: Page, messageId: string) =>
  page.locator(`[data-vrow-key="${messageId}"], [data-vrow-key^="${messageId}:"]`);

export const openAgentChain = async (turn: Locator) => {
  const chain = turn.filter({ has: turn.page().locator(CHAIN_TRIGGER) }).first();
  const trigger = chain.locator(CHAIN_TRIGGER).first();

  await expect(trigger).toHaveAttribute("aria-expanded", "false", CHAIN_APPEARS);
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(chain.getByText(CHAIN_STEPS_LOAD_FAILED)).toHaveCount(0);

  return chain;
};
