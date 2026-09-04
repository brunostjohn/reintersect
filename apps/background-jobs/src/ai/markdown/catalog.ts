import {
  BUTTON_META,
  CALLOUT_META,
  CARD_META,
  DETAILS_META,
  STAT_META,
  STATS_META,
  STEP_META,
  STEPS_META,
  SUGGESTION_META,
  SUGGESTIONS_META,
  TAB_META,
  TABS_META,
} from "./blockTags";
import { CHART_META, POINT_META } from "./chartTags";
import { COMPARISON_META, CTA_META, FAQ_META, WALKTHROUGH_META } from "./compositeTags";
import { BADGE_META, CITE_META, KBD_META, MENTION_META } from "./inlineTags";
import { FILE_DOWNLOAD_META, GALLERY_META, IMAGE_META } from "./mediaTags";

export const AGENT_MDX_CATALOG = [
  MENTION_META,
  CITE_META,
  BADGE_META,
  KBD_META,
  BUTTON_META,
  CALLOUT_META,
  CARD_META,
  DETAILS_META,
  STEPS_META,
  STEP_META,
  STATS_META,
  STAT_META,
  TABS_META,
  TAB_META,
  SUGGESTIONS_META,
  SUGGESTION_META,
  GALLERY_META,
  IMAGE_META,
  FILE_DOWNLOAD_META,
  COMPARISON_META,
  FAQ_META,
  CTA_META,
  WALKTHROUGH_META,
  CHART_META,
  POINT_META,
] as const;

export type AgentTagName = (typeof AGENT_MDX_CATALOG)[number]["name"];

export const AGENT_INLINE_TAG_NAMES: readonly AgentTagName[] = AGENT_MDX_CATALOG.filter(
  ({ placement }) => placement === "inline",
).map(({ name }) => name);
