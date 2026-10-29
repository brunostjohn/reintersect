// i18n-ignore-file: storybook fixtures standing in for a story's History entries and moments
import type { StoryMomentKind } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Duration } from "effect";

const DAY_MS = Duration.toMillis(Duration.days(1));

export const HISTORY_NOW = Date.now();

export const HISTORY_GATE = "circle:team-design";

const DAY_LEAD = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const MONTH_LEAD = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" });

const PROVENANCE = {
  type: "provenance",
  attrs: {
    sources: [
      {
        kind: "chat_message",
        ref: "message-push-1",
        quote: "Push is slipping a sprint while we move Zero to the new store",
      },
    ],
  },
};

const daysAgo = (days: number) => HISTORY_NOW - days * DAY_MS;

const dayLead = (days: number) => `${DAY_LEAD.format(daysAgo(days))}: `;

const monthLead = (days: number) => `${MONTH_LEAD.format(daysAgo(days))}: `;

const text = (value: string, marks?: JSONContent["marks"]): JSONContent =>
  marks === undefined ? { type: "text", text: value } : { type: "text", text: value, marks };

const entry = (blockId: string, lead: string, ...content: Array<JSONContent>): JSONContent => ({
  type: "paragraph",
  attrs: { blockId },
  content: lead === "" ? content : [text(lead), ...content],
});

export const HISTORY_REGION: JSONContent = {
  type: STORY_NODE.region,
  attrs: { kind: "history", blockId: "region-history" },
};

export const HISTORY_ENTRIES: ReadonlyArray<JSONContent> = [
  entry(
    "history-fold",
    monthLead(75),
    text("The team compared Expo with a native rewrite and spoke to two agencies."),
  ),
  entry(
    "history-expo",
    dayLead(44),
    text("Kai picked Expo after the agency calls, so the app shares its editor with the web."),
  ),
  {
    type: STORY_NODE.privateSection,
    attrs: { blockId: "private-history", gate: HISTORY_GATE },
    content: [
      entry(
        "history-design",
        dayLead(23),
        text("Design asked for one more pass on the empty states before anything ships."),
      ),
    ],
  },
  entry(
    "history-push",
    dayLead(9),
    text("Push notifications slipped a sprint ", [PROVENANCE]),
    text("while the Zero client moved to the new store."),
  ),
  entry("history-hand", "", text("Mira wants a short changelog in the TestFlight notes.")),
  entry(
    "history-review",
    dayLead(4),
    text(
      "Grace reviewed the onboarding screens with Kai and Theo. They kept the three-step flow, cut the permissions screen in favour of asking in context, moved the sign-in choice above the fold, and agreed the empty inbox needs a real illustration before the beta goes to the first forty teams.",
    ),
  ),
  entry(
    "history-build",
    dayLead(1),
    text("Kai cut TestFlight build 214 and sent it to the internal group."),
  ),
];

interface HistoryMomentOptions {
  readonly id: string;
  readonly kind: StoryMomentKind;
  readonly title: string;
  readonly days: number;
  readonly gated?: boolean;
}

const moment = ({ id, kind, title, days, gated = false }: HistoryMomentOptions) => ({
  id,
  storyId: "story-history",
  kind: kind === "call" ? ("call" as const) : ("conversation" as const),
  momentKind: kind,
  momentTitle: title,
  occurredAt: daysAgo(days),
  lastActivityAt: daysAgo(days),
  state: "active" as const,
  gateKind: gated ? ("circle" as const) : ("story" as const),
  gateKey: gated ? HISTORY_GATE : "story",
});

export const HISTORY_MOMENTS = [
  moment({
    id: "moment-offline",
    kind: "decision",
    title: "Ship offline mode behind a setting",
    days: 3,
  }),
  moment({
    id: "moment-android",
    kind: "agreed",
    title: "Android follows two weeks after iOS",
    days: 12,
  }),
  moment({
    id: "moment-planning",
    kind: "call",
    title: "Planning call with Grace and Kai",
    days: 26,
  }),
  moment({
    id: "moment-pricing",
    kind: "decision",
    title: "Keep founder pricing until March",
    days: 31,
    gated: true,
  }),
];

interface HistoryMomentRowsOptions {
  readonly count: number;
  readonly limit: number;
}

export const historyMomentRows = ({ count, limit }: HistoryMomentRowsOptions) =>
  Array.take(Array.take(HISTORY_MOMENTS, count), limit);

export const longHistoryEntries = (
  count: number,
  spacingDays: number,
): ReadonlyArray<JSONContent> =>
  Array.makeBy(count, (index) =>
    entry(
      `history-long-${index}`,
      dayLead((count - index) * spacingDays + 1),
      text(`Week ${index + 1} of the beta: the team triaged crash reports and shipped fixes.`),
    ),
  );
