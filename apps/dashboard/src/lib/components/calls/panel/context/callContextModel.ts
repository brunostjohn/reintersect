import type { CallRelatedKind } from "@reintersect/backend/schema";
import type { CallNoun } from "$lib/components/calls/callNoun.svelte";
import type { CallEcho, CallLiveItem } from "$lib/components/calls/types";
import type { CallContext, CallContextCommitment, CallContextNextStep } from "./types";
import CheckCheck from "@lucide/svelte/icons/check-check";
import Clock from "@lucide/svelte/icons/clock";
import MessageCircle from "@lucide/svelte/icons/message-circle";
import MessageCircleReply from "@lucide/svelte/icons/message-circle-reply";
import Phone from "@lucide/svelte/icons/phone";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, Order } from "effect";
import { withRecapSegment } from "$lib/memory/callSource";

export const CONTEXT_SECTION_LIMIT = 3;

const DUE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const byDueDate = Order.mapInput(
  Order.number,
  (commitment: CallContextCommitment) => commitment.dueAt ?? Number.POSITIVE_INFINITY,
);

export const orderOpenCommitments = (open: readonly CallContextCommitment[]) =>
  Array.sort(open, byDueDate);

export const contextFingerprint = ({ settled, open, lastCall }: CallContext) =>
  [
    ...Array.map(settled.decisions, (decision) =>
      decision.kind === "decision" ? `d:${decision.decisionId}` : `c:${decision.memoryId}`,
    ),
    ...Array.map(settled.owners, (owner) => `o:${owner.memberId}`),
    ...Array.map(open, (commitment) => `k:${commitment.memoryId}`),
    ...(lastCall === null ? [] : [`l:${lastCall.callId}`]),
  ].join("|");

export const contextCounts = ({ settled, open, lastCall }: CallContext) => ({
  settled_count: settled.decisions.length,
  owner_count: settled.owners.length,
  open_count: open.length,
  has_last_call: lastCall !== null,
});

export const hasBackground = (context: CallContext) => {
  const counts = contextCounts(context);

  return counts.settled_count + counts.owner_count + counts.open_count > 0 || counts.has_last_call;
};

export const hasContent = (context: CallContext) =>
  hasBackground(context) || context.related.length > 0;

export const keepLastRelated = (previous: CallContext | undefined, fresh: CallContext) =>
  fresh.related.length > 0 || previous === undefined || previous.related.length === 0
    ? fresh
    : { ...fresh, topics: previous.topics, related: previous.related };

export const commitmentText = ({ name, text }: CallContextCommitment) =>
  text.startsWith(`${name}: `) ? text.slice(name.length + 2) : text;

const citeSeq = (cite: string) => Number.parseInt(cite.slice(1), 10);

interface NextStepHrefOptions {
  readonly permalink: string;
  readonly step: CallContextNextStep;
}

export const nextStepHref = ({ permalink, step }: NextStepHrefOptions) =>
  withRecapSegment({
    href: permalink,
    seq: Option.getOrNull(Option.map(Array.head(step.cites), citeSeq)),
    source: "citation",
  });

export const dueLabel = (dueAt: number | null) =>
  dueAt === null
    ? m.calls_panel_context_no_due_date()
    : m.calls_panel_context_due({ date: DUE_FORMAT.format(dueAt) });

export const nextStepDueLabel = ({ due }: CallContextNextStep) =>
  due === null ? null : dueLabel(Date.parse(`${due}T00:00:00Z`));

export const relatedGlyph = (kind: CallRelatedKind) =>
  Match.value(kind).pipe(
    Match.when("decision", () => CheckCheck),
    Match.when("commitment", () => Clock),
    Match.when("conversation", () => MessageCircle),
    Match.when("reply", () => MessageCircleReply),
    Match.when("call", () => Phone),
    Match.exhaustive,
  );

export const relatedKindLabel = (kind: CallRelatedKind, noun: CallNoun) =>
  Match.value(kind).pipe(
    Match.when("decision", () => m.calls_panel_echo_kind_settled()),
    Match.when("commitment", () => m.calls_panel_context_related_kind_commitment()),
    Match.when("conversation", () => m.calls_panel_context_related_kind_conversation()),
    Match.when("reply", () => m.calls_panel_context_related_kind_reply()),
    Match.when("call", () => m.calls_panel_echo_kind_earlier_call({ noun })),
    Match.exhaustive,
  );

export const relatedHeading = (topics: readonly string[]) =>
  Option.match(Array.head(topics), {
    onNone: () => m.calls_panel_context_section_related(),
    onSome: (topic) => m.calls_panel_context_section_related_topic({ topic }),
  });

export const echoesBesideItems = (echoes: readonly CallEcho[], items: readonly CallLiveItem[]) => {
  const itemIds = new Set(Array.map(items, ({ id }) => id));

  return Array.filter(echoes, ({ id }) => !itemIds.has(id));
};
