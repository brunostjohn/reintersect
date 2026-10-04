import type { ChatImportProvider } from "$lib/components/chatImport/types";
import type { SetupIcon } from "$lib/components/setup/stepVisuals";
import type { OnboardingStepSlug } from "./steps";
import Building2 from "@lucide/svelte/icons/building-2";
import Import from "@lucide/svelte/icons/import";
import UserRound from "@lucide/svelte/icons/user-round";
import { Option } from "effect";
import DiscordGlyph from "$lib/components/chatImport/brand/DiscordGlyph.svelte";
import SlackGlyph from "$lib/components/chatImport/brand/SlackGlyph.svelte";
import { SETUP_ITEM_ICONS } from "$lib/components/setup/stepVisuals";
import { importWizardAt } from "./steps";

export const ONBOARDING_STEP_VISUALS: Record<OnboardingStepSlug, SetupIcon> = {
  you: UserRound,
  workspace: Building2,
  import: Import,
  domain: SETUP_ITEM_ICONS.domain,
  team: SETUP_ITEM_ICONS.invite,
  tools: SETUP_ITEM_ICONS.integrations,
  plan: SETUP_ITEM_ICONS.plan,
};

const IMPORT_PROVIDER_GLYPHS: Record<ChatImportProvider, SetupIcon> = {
  slack: SlackGlyph,
  discord: DiscordGlyph,
};

export const onboardingStepVisual = (slug: OnboardingStepSlug, pathname: string) =>
  importWizardAt(pathname).pipe(
    Option.filter(() => slug === "import"),
    Option.match({
      onNone: () => ONBOARDING_STEP_VISUALS[slug],
      onSome: (provider) => IMPORT_PROVIDER_GLYPHS[provider],
    }),
  );
