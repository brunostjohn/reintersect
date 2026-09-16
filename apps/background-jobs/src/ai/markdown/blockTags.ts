import type { AgentMdxTagMeta } from "./types";

export interface ButtonAttrs {
  href: string;
  label: string;
  variant?: "default" | "secondary" | "outline" | "ghost" | "link";
}

export const BUTTON_META = {
  name: "Button",
  placement: "block",
  selfClosing: true,
  description: "A styled link button for the single clearest next action.",
  example: '<Button href="https://linear.app/reintersect/issue/REI-42" label="Open REI-42" />',
  whenToUse:
    "When one obvious action follows from your answer — open a document, review a PR, visit a page. One or two per response at most; for a source use Cite and for Reintersect content use Mention instead of a bare link.",
  propDescriptions: {
    href: "Absolute https URL the button opens. Anything else renders the label as plain text.",
    label: "The action phrase on the button, verb first.",
    variant: 'Visual weight: "default" (primary), "secondary", "outline", "ghost", or "link".',
  },
} as const satisfies AgentMdxTagMeta<ButtonAttrs>;

export interface PreviewAttrs {
  url: string;
  name?: string;
}

export const PREVIEW_META = {
  name: "Preview",
  placement: "block",
  selfClosing: true,
  description: "Opens an app preview published from the coding sandbox in a new tab.",
  example:
    '<Preview url="https://3000-main-acme-clx123abc456.previews.reintersect.com" name="Storefront" />',
  whenToUse:
    "Every time StartPreview, ListPreviews, or GetWorkStatus reports a preview with status active, and whenever the user asks where to open the app. It is the only place a preview URL appears: never repeat it as prose or a markdown link, never type or guess a preview hostname, and never present a waiting_for_server preview as live.",
  propDescriptions: {
    url: "The preview url exactly as the tool returned it.",
    name: "Optional short app name for the card, like the name passed to StartPreview. The hostname renders underneath.",
  },
} as const satisfies AgentMdxTagMeta<PreviewAttrs>;

export interface CardAttrs {
  title?: string;
  description?: string;
}

export const CARD_META = {
  name: "Card",
  placement: "block",
  selfClosing: false,
  description: "A bordered card grouping related content under an optional title and description.",
  example:
    '<Card title="Rollout status" description="What changes for workspaces this week">\nExports now include archived circles, and admins get the new audit filters.\n</Card>',
  whenToUse:
    "To set a self-contained chunk — a summary, a proposal, a result — apart from the surrounding prose. Skip it when a heading and a paragraph carry the same weight.",
  propDescriptions: {
    title: "Card heading.",
    description: "One muted line under the title.",
  },
} as const satisfies AgentMdxTagMeta<CardAttrs>;

export interface DetailsAttrs {
  title: string;
  open?: boolean;
}

export const DETAILS_META = {
  name: "Details",
  placement: "block",
  selfClosing: false,
  description: "A collapsible section, closed by default, that expands on click.",
  example:
    '<Details title="Why the retry backs off exponentially">\nEach attempt doubles the wait so a struggling provider gets room to recover.\n</Details>',
  whenToUse:
    "For depth most readers can skip — long explanations, raw output, edge-case notes. Keep the essential answer outside so nobody has to expand to understand you.",
  propDescriptions: {
    title: "The always-visible summary line.",
    open: "Pass open={true} to start expanded; omit otherwise.",
  },
} as const satisfies AgentMdxTagMeta<DetailsAttrs>;

export type StepsAttrs = Record<string, never>;

export const STEPS_META = {
  name: "Steps",
  placement: "block",
  selfClosing: false,
  description: "A numbered sequence of steps with connector lines, one Step child per step.",
  example:
    '<Steps>\n<Step title="Create the branch">\nBranch from dev, never from main.\n</Step>\n<Step title="Run the checks">\nTypecheck first, then the affected package tests.\n</Step>\n</Steps>',
  whenToUse:
    "For instructions the reader performs in order. For unordered points use a plain list instead.",
  propDescriptions: {},
} as const satisfies AgentMdxTagMeta<StepsAttrs>;

export interface StepAttrs {
  title?: string;
}

export const STEP_META = {
  name: "Step",
  parent: "Steps",
  placement: "block",
  selfClosing: false,
  description: "One step inside Steps, with a title line and markdown children.",
  example: '<Step title="Run the checks">\nTypecheck first, then the tests.\n</Step>',
  whenToUse: "Only directly inside Steps, each on its own lines.",
  propDescriptions: {
    title: "Short imperative step name.",
  },
} as const satisfies AgentMdxTagMeta<StepAttrs>;

export type StatsAttrs = Record<string, never>;

export const STATS_META = {
  name: "Stats",
  placement: "block",
  selfClosing: false,
  description: "A responsive grid of metric tiles, one self-closing Stat child per metric.",
  example:
    '<Stats>\n<Stat label="Open PRs" value="14" />\n<Stat label="Cycle time" value="2.1d" delta="-18%" />\n<Stat label="Deploys" value="9" delta="+3" />\n</Stats>',
  whenToUse:
    "When a handful of numbers are the answer — counts, durations, rates. Three or four tiles read best; for more than six use a table.",
  propDescriptions: {},
} as const satisfies AgentMdxTagMeta<StatsAttrs>;

export interface StatAttrs {
  label: string;
  value: string;
  delta?: string;
}

export const STAT_META = {
  name: "Stat",
  parent: "Stats",
  placement: "block",
  selfClosing: true,
  description: "One metric tile inside Stats.",
  example: '<Stat label="Cycle time" value="2.1d" delta="-18%" />',
  whenToUse: "Only directly inside Stats, one per line.",
  propDescriptions: {
    label: "What the number measures.",
    value: "The number itself, formatted as the reader should see it.",
    delta: 'Change versus the previous period, signed: "+12%" or "-3". The sign picks the color.',
  },
} as const satisfies AgentMdxTagMeta<StatAttrs>;

export type TabsAttrs = Record<string, never>;

export const TABS_META = {
  name: "Tabs",
  placement: "block",
  selfClosing: false,
  description: "A tab strip showing one Tab child at a time.",
  example:
    '<Tabs>\n<Tab label="pnpm">\nRun pnpm add @reintersect/sdk in the workspace root.\n</Tab>\n<Tab label="bun">\nRun bun add @reintersect/sdk instead.\n</Tab>\n</Tabs>',
  whenToUse:
    "For alternatives of the same content where the reader picks one — per-tool commands, per-platform paths. Sequential content belongs in Steps; unrelated sections belong under headings.",
  propDescriptions: {},
} as const satisfies AgentMdxTagMeta<TabsAttrs>;

export interface TabAttrs {
  label: string;
}

export const TAB_META = {
  name: "Tab",
  parent: "Tabs",
  placement: "block",
  selfClosing: false,
  description: "One panel inside Tabs, holding markdown children.",
  example: '<Tab label="pnpm">\nRun pnpm add @reintersect/sdk.\n</Tab>',
  whenToUse: "Only directly inside Tabs.",
  propDescriptions: {
    label: "Short trigger text shown in the tab strip.",
  },
} as const satisfies AgentMdxTagMeta<TabAttrs>;

export type SuggestionsAttrs = Record<string, never>;

export const SUGGESTIONS_META = {
  name: "Suggestions",
  placement: "block",
  selfClosing: false,
  description:
    "A row of quick-reply chips; clicking one sends its label as the user's next message.",
  example:
    '<Suggestions>\n<Suggestion label="Summarize the thread instead" />\n<Suggestion label="Draft a reply to Fabia" />\n</Suggestions>',
  whenToUse:
    "Only at the very end of a response, with at most three, when the next step is genuinely ambiguous and each option is something the user would plausibly type. Skip them when the follow-up is obvious.",
  propDescriptions: {},
} as const satisfies AgentMdxTagMeta<SuggestionsAttrs>;

export interface SuggestionAttrs {
  label: string;
}

export const SUGGESTION_META = {
  name: "Suggestion",
  parent: "Suggestions",
  placement: "block",
  selfClosing: true,
  description: "One quick-reply chip inside Suggestions.",
  example: '<Suggestion label="Draft a reply to Fabia" />',
  whenToUse: "Only directly inside Suggestions, one per line.",
  propDescriptions: {
    label: "Sent verbatim as the user's next message, so phrase it as the user would write it.",
  },
} as const satisfies AgentMdxTagMeta<SuggestionAttrs>;

export interface CalloutAttrs {
  variant?: "info" | "success" | "warning" | "danger";
  title?: string;
}

export const CALLOUT_META = {
  name: "Callout",
  placement: "block",
  selfClosing: false,
  description: "A titled, emphasized note box with an icon, holding markdown children.",
  example:
    '<Callout variant="warning" title="Rotate the key first">\nThe old key stays valid for 24 hours after rotation, so revoke it explicitly.\n</Callout>',
  whenToUse:
    "For a highlight the reader must not miss, especially with a title. For plain untitled asides prefer a > [!NOTE] alert, which also renders line by line while streaming.",
  propDescriptions: {
    variant: '"info" (default), "success", "warning", or "danger".',
    title: "Short bold heading; omit it for a plain note.",
  },
} as const satisfies AgentMdxTagMeta<CalloutAttrs>;
