// i18n-ignore-file: provider product names used as data
import type { OnboardingFlow } from "$lib/components/onboarding/steps";

export interface SuggestedToolkit {
  readonly slug: string;
  readonly name: string;
}

export const WORKSPACE_SUGGESTIONS: readonly SuggestedToolkit[] = [
  { slug: "notion", name: "Notion" },
  { slug: "googledrive", name: "Drive" },
  { slug: "figma", name: "Figma" },
  { slug: "posthog", name: "PostHog" },
  { slug: "stripe", name: "Stripe" },
  { slug: "vercel", name: "Vercel" },
];

export const PERSONAL_SUGGESTIONS: readonly SuggestedToolkit[] = [
  { slug: "gmail", name: "Gmail" },
  { slug: "googlecalendar", name: "Google Calendar" },
  { slug: "notion", name: "Notion" },
  { slug: "googledrive", name: "Drive" },
  { slug: "figma", name: "Figma" },
  { slug: "posthog", name: "PostHog" },
];

export const suggestionsForFlow = (flow: OnboardingFlow) =>
  flow === "owner" ? WORKSPACE_SUGGESTIONS : PERSONAL_SUGGESTIONS;
