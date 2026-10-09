import type { AgentMdxComponent } from "./types";
import {
  BADGE_META,
  CALLOUT_META,
  CARD_META,
  CHART_META,
  COMPARISON_META,
  CTA_META,
  DETAILS_META,
  FAQ_META,
  KBD_META,
  POINT_META,
  STAT_META,
  STATS_META,
  STEP_META,
  STEPS_META,
  TAB_META,
  TABS_META,
  WALKTHROUGH_META,
} from "@reintersect/background-jobs/ai/markdown";
import MdxBadge from "#components/MdxBadge.svelte";
import MdxCallout from "#components/MdxCallout.svelte";
import MdxCard from "#components/MdxCard.svelte";
import MdxChart from "#components/MdxChart.svelte";
import MdxComparison from "#components/MdxComparison.svelte";
import MdxCta from "#components/MdxCta.svelte";
import MdxCustomEmoji from "#components/MdxCustomEmoji.svelte";
import MdxDetails from "#components/MdxDetails.svelte";
import MdxFaq from "#components/MdxFaq.svelte";
import MdxKbd from "#components/MdxKbd.svelte";
import MdxPoint from "#components/MdxPoint.svelte";
import MdxStat from "#components/MdxStat.svelte";
import MdxStats from "#components/MdxStats.svelte";
import MdxStep from "#components/MdxStep.svelte";
import MdxSteps from "#components/MdxSteps.svelte";
import MdxTab from "#components/MdxTab.svelte";
import MdxTabs from "#components/MdxTabs.svelte";
import MdxWalkthrough from "#components/MdxWalkthrough.svelte";
import { CUSTOM_EMOJI_TAG_NAME } from "./customEmojiExtension";

export const AGENT_MDX_PURE_COMPONENTS = {
  [BADGE_META.name]: MdxBadge,
  [KBD_META.name]: MdxKbd,
  [CALLOUT_META.name]: MdxCallout,
  [CARD_META.name]: MdxCard,
  [DETAILS_META.name]: MdxDetails,
  [STEPS_META.name]: MdxSteps,
  [STEP_META.name]: MdxStep,
  [STATS_META.name]: MdxStats,
  [STAT_META.name]: MdxStat,
  [TABS_META.name]: MdxTabs,
  [TAB_META.name]: MdxTab,
  [COMPARISON_META.name]: MdxComparison,
  [FAQ_META.name]: MdxFaq,
  [CTA_META.name]: MdxCta,
  [WALKTHROUGH_META.name]: MdxWalkthrough,
  [CHART_META.name]: MdxChart,
  [POINT_META.name]: MdxPoint,
  [CUSTOM_EMOJI_TAG_NAME]: MdxCustomEmoji,
} satisfies Readonly<Record<string, AgentMdxComponent>>;
