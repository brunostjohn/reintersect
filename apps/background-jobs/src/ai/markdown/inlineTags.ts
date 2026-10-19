import type { AgentMdxTagMeta } from "./types";

export interface MentionAttrs {
  type: "circle" | "person" | "conversation";
  id?: string;
  slug?: string;
}

export const MENTION_META = {
  name: "Mention",
  placement: "inline",
  selfClosing: true,
  description: "A live, interactive chip referencing a circle, person, or conversation.",
  example: 'Ask in <Mention type="circle" id="01JCIRCLE" /> before shipping.',
  whenToUse:
    "Whenever you name a circle, person, or conversation you have an id for — a chip beats a bare name. Never invent an id; an unknown id renders as an unavailable chip. Do not add a label attribute — the chip resolves the current name itself.",
  propDescriptions: {
    type: 'One of "circle", "person", or "conversation". Conversations include circle conversations and agent chats; the reader resolves the id.',
    id: "The item's id. Prefer it always: SearchReintersect returns ids for people, circles, and conversations; GetCircles and GetConversations also return their respective ids.",
    slug: 'Circle slug, accepted for circles only when you have no id: <Mention type="circle" slug="design" />.',
  },
} as const satisfies AgentMdxTagMeta<MentionAttrs>;

export interface BadgeAttrs {
  label: string;
  variant?: "secondary" | "default" | "outline" | "destructive";
}

export const BADGE_META = {
  name: "Badge",
  placement: "inline",
  selfClosing: true,
  description: "A small status pill for short labels like states, categories, or counts.",
  example: 'Deploys are <Badge label="paused" variant="destructive" /> until the incident closes.',
  whenToUse:
    "For one-or-two-word statuses and labels inline with the sentence. Not a substitute for emphasis — use **bold** for that — and never for whole sentences.",
  propDescriptions: {
    label: "The short text inside the pill.",
    variant: 'Visual tone: "secondary" (default), "default" (brand), "outline", or "destructive".',
  },
} as const satisfies AgentMdxTagMeta<BadgeAttrs>;

export interface CiteAttrs {
  url: string;
}

export const CITE_META = {
  name: "Cite",
  placement: "inline",
  selfClosing: true,
  description:
    "Attributes the sentence before it to one external source, as a small chip carrying the site's favicon and, on hover, the page title and date.",
  example:
    'Anthropic reached a $965B valuation in May 2026. <Cite url="https://fortune.com/2026/06/01/anthropic-files-ipo/" />',
  whenToUse:
    "Immediately after any sentence built on something you read on the web, using a url a search returned verbatim. This replaces a sources list: never end a reply with a Sources or References section, and never restate the same url twice in a row. Ordinary Markdown links still belong in the prose whenever the link itself is the point — a profile the reader should open, a page you are telling them to visit — while Cite is for backing up a claim you just made.",
  propDescriptions: {
    url: "The source's absolute https url, copied exactly from the search result that supports the sentence. Never invent one, and never point it at a Reintersect page — link those with Mention tags instead.",
  },
} as const satisfies AgentMdxTagMeta<CiteAttrs>;

export interface KbdAttrs {
  keys: string;
}

export const KBD_META = {
  name: "Kbd",
  placement: "inline",
  selfClosing: true,
  description: "A keyboard shortcut chip with platform-aware modifier glyphs.",
  example: 'Press <Kbd keys="mod+K" /> to open the command menu.',
  whenToUse:
    'Whenever you tell the reader to press keys. Write "mod" for the platform command or control key so both platforms read correctly.',
  propDescriptions: {
    keys: 'The shortcut with keys joined by +, like "mod+K", "shift+enter", or "ctrl+alt+P".',
  },
} as const satisfies AgentMdxTagMeta<KbdAttrs>;

export interface AssetRefAttrs {
  assetId: string;
  page?: string;
  time?: string;
  label?: string;
}

export const ASSET_REF_META = {
  name: "AssetRef",
  placement: "inline",
  selfClosing: true,
  description:
    "Cites a place in a workspace file as a chip: a page, slide, sheet, or section of a document, or a moment in a video, which the chip plays from that time.",
  example: 'Churn fell to 3% in the third quarter. <AssetRef assetId="clx123" page="4" />',
  whenToUse:
    'Right after a sentence built on something you read in a file with ViewAsset, FindInAsset, or RenderAssetPage, so the reader can check the source. Pass page for a page, slide, sheet, or section, and time for a video moment: <AssetRef assetId="clx456" time="83" />. Use the asset id you opened, or the attachmentId of a video you published.',
  propDescriptions: {
    assetId:
      "The exact asset id you passed to ViewAsset for that file, or the id in a video's marker.",
    page: "Optional 1-based page or slide the claim comes from, as the outline numbers it.",
    time: 'Optional whole seconds from the start of a video, as a quoted string: time="83"; convert m:ss to seconds, 1:23 is 83; never cite a time you did not read.',
    label:
      "Optional short name for the place, such as a sheet or section title. Never put a path or URL here.",
  },
} as const satisfies AgentMdxTagMeta<AssetRefAttrs>;

export interface VideoMomentAttrs {
  assetId: string;
  time: string;
  label?: string;
}

export const VIDEO_MOMENT_META = {
  name: "VideoMoment",
  placement: "inline",
  selfClosing: true,
  description:
    "A timestamp chip that seeks a workspace video. Superseded by AssetRef with time; kept so stored messages still render.",
  example:
    'The pricing change is announced at <VideoMoment assetId="clx123" time="83" label="pricing" />.',
  whenToUse:
    "Right after a sentence about something said or shown in a video, using a time you read from ViewAsset's [m:ss] transcript lines or frames, or from a [moment …] marker. Convert m:ss to whole seconds: 1:23 is 83. Never cite a moment you have not read.",
  propDescriptions: {
    assetId: "The video's asset id, exactly as in the marker or ViewAsset result.",
    time: 'Whole seconds from the start as a quoted string: time="83".',
    label: "Optional two-to-four word description; the chip always shows the timestamp.",
  },
} as const satisfies AgentMdxTagMeta<VideoMomentAttrs>;
