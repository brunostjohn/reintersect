import type { StreamdownProps } from "svelte-streamdown";
import { CUSTOM_EMOJI_TAG_NAME } from "@reintersect/agent-markdown-svelte";
import {
  type AgentTagName,
  type AnyAgentMdxTagMeta,
  ASSET_REF_META,
  BADGE_META,
  BUTTON_META,
  CALLOUT_META,
  CARD_META,
  CHART_META,
  CITE_META,
  COMPARISON_META,
  CTA_META,
  DETAILS_META,
  FAQ_META,
  FILE_DOWNLOAD_META,
  FILE_GALLERY_META,
  GALLERY_META,
  IMAGE_META,
  KBD_META,
  MENTION_META,
  POINT_META,
  PREVIEW_META,
  STAT_META,
  STATS_META,
  STEP_META,
  STEPS_META,
  SUGGESTION_META,
  SUGGESTIONS_META,
  TAB_META,
  TABS_META,
  VIDEO_META,
  VIDEO_MOMENT_META,
  WALKTHROUGH_META,
} from "@reintersect/background-jobs/ai/markdown";
import { AgentMention } from "$lib/components/agents/mentions";
import {
  MdxAssetRef,
  MdxBadge,
  MdxButton,
  MdxCallout,
  MdxCard,
  MdxChart,
  MdxCite,
  MdxComparison,
  MdxCta,
  MdxCustomEmoji,
  MdxDetails,
  MdxFaq,
  MdxFileDownload,
  MdxFileGallery,
  MdxGallery,
  MdxImage,
  MdxKbd,
  MdxPoint,
  MdxPreview,
  MdxStat,
  MdxStats,
  MdxStep,
  MdxSteps,
  MdxSuggestion,
  MdxSuggestions,
  MdxTab,
  MdxTabs,
  MdxVideo,
  MdxVideoMoment,
  MdxWalkthrough,
} from "./components";

type AgentMdxComponent = NonNullable<StreamdownProps["mdxComponents"]>[string];

interface AgentMdxEntry {
  readonly meta: AnyAgentMdxTagMeta;
  readonly component: AgentMdxComponent;
}

export const AGENT_MDX_ENTRIES = [
  { meta: MENTION_META, component: AgentMention },
  { meta: BADGE_META, component: MdxBadge },
  { meta: CITE_META, component: MdxCite },
  { meta: ASSET_REF_META, component: MdxAssetRef },
  { meta: KBD_META, component: MdxKbd },
  { meta: VIDEO_MOMENT_META, component: MdxVideoMoment },
  { meta: BUTTON_META, component: MdxButton },
  { meta: PREVIEW_META, component: MdxPreview },
  { meta: CALLOUT_META, component: MdxCallout },
  { meta: CARD_META, component: MdxCard },
  { meta: DETAILS_META, component: MdxDetails },
  { meta: STEPS_META, component: MdxSteps },
  { meta: STEP_META, component: MdxStep },
  { meta: STATS_META, component: MdxStats },
  { meta: STAT_META, component: MdxStat },
  { meta: TABS_META, component: MdxTabs },
  { meta: TAB_META, component: MdxTab },
  { meta: SUGGESTIONS_META, component: MdxSuggestions },
  { meta: SUGGESTION_META, component: MdxSuggestion },
  { meta: GALLERY_META, component: MdxGallery },
  { meta: IMAGE_META, component: MdxImage },
  { meta: FILE_DOWNLOAD_META, component: MdxFileDownload },
  { meta: FILE_GALLERY_META, component: MdxFileGallery },
  { meta: VIDEO_META, component: MdxVideo },
  { meta: COMPARISON_META, component: MdxComparison },
  { meta: FAQ_META, component: MdxFaq },
  { meta: CTA_META, component: MdxCta },
  { meta: WALKTHROUGH_META, component: MdxWalkthrough },
  { meta: CHART_META, component: MdxChart },
  { meta: POINT_META, component: MdxPoint },
] as const satisfies readonly AgentMdxEntry[];

export const AGENT_MDX_COMPONENTS = Object.fromEntries(
  AGENT_MDX_ENTRIES.map(({ meta, component }): [AgentTagName, AgentMdxComponent] => [
    meta.name,
    component,
  ]),
) as Readonly<Record<AgentTagName, AgentMdxComponent>>;

export const AGENT_MARKDOWN_MDX_COMPONENTS = {
  ...AGENT_MDX_COMPONENTS,
  [CUSTOM_EMOJI_TAG_NAME]: MdxCustomEmoji,
};

type RegisteredTagName = (typeof AGENT_MDX_ENTRIES)[number]["meta"]["name"];

type AgentMdxRegistryCovers = [AgentTagName] extends [RegisteredTagName]
  ? true
  : ["unregistered tags", Exclude<AgentTagName, RegisteredTagName>];

export const AGENT_MDX_REGISTRY_COVERS: AgentMdxRegistryCovers = true;
