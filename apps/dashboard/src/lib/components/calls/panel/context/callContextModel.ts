import type { CallContext, CallContextCommitment, CallContextNextStep } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option, Order } from "effect";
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
    ...Array.map(settled.owners, (owner) => `o:${owner.memoryId}`),
    ...Array.map(open, (commitment) => `k:${commitment.memoryId}`),
    ...(lastCall === null ? [] : [`l:${lastCall.callId}`]),
  ].join("|");

export const contextCounts = ({ settled, open, lastCall }: CallContext) => ({
  settled_count: settled.decisions.length,
  owner_count: settled.owners.length,
  open_count: open.length,
  has_last_call: lastCall !== null,
});

export const hasContent = (context: CallContext) => {
  const counts = contextCounts(context);

  return counts.settled_count + counts.owner_count + counts.open_count > 0 || counts.has_last_call;
};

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
