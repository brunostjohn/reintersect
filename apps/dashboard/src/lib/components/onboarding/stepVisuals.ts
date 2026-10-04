import type { SetupIcon } from "$lib/components/setup/stepVisuals";
import type { OnboardingStepSlug } from "./steps";
import Building2 from "@lucide/svelte/icons/building-2";
import UserRound from "@lucide/svelte/icons/user-round";
import SlackGlyph from "@reintersect/connect-svelte/components/SlackGlyph";
import { SETUP_ITEM_ICONS } from "$lib/components/setup/stepVisuals";

export const ONBOARDING_STEP_VISUALS: Record<OnboardingStepSlug, SetupIcon> = {
  you: UserRound,
  workspace: Building2,
  slack: SlackGlyph,
  domain: SETUP_ITEM_ICONS.domain,
  team: SETUP_ITEM_ICONS.invite,
  tools: SETUP_ITEM_ICONS.integrations,
  plan: SETUP_ITEM_ICONS.plan,
};
