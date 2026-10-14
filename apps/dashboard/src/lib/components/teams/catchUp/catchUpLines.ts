import type { AgentMemoryKind } from "@reintersect/database";
import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { FrontendAnalyticsEventProperties } from "$lib/analytics/types";
import { m } from "@reintersect/copy/messages";
import { chatMessagePath, conversationPath } from "@reintersect/effect/schema";
import { Option } from "effect";
import { conversationRowTitle } from "$lib/conversationTitle";
import { callRecapSegmentHref, callSourceLabel } from "$lib/memory/callSource";

export type CatchUpMemory = QueryResultType<typeof queries.memories.sinceLastLook>[number];

export type CatchUpSource = FrontendAnalyticsEventProperties["circle_catch_up_clicked"]["source"];

export interface CatchUpLine {
  readonly kind: AgentMemoryKind;
  readonly label: string;
  readonly href: string | null;
  readonly source: CatchUpSource;
  readonly sourceLabel: string | null;
  readonly sourceId: string;
  readonly text: string;
}

interface CatchUpGroup {
  readonly kinds: readonly AgentMemoryKind[];
  readonly label: string;
}

const CATCH_UP_GROUPS: readonly CatchUpGroup[] = [
  { kinds: ["decision"], label: m.circles_catch_up_group_settled() },
  { kinds: ["profile", "work_state"], label: m.circles_catch_up_group_ownership() },
  { kinds: ["commitment"], label: m.circles_catch_up_group_committed() },
];

const newestOf = (rows: readonly CatchUpMemory[], kinds: readonly AgentMemoryKind[]) =>
  rows.filter((row) => kinds.includes(row.kind)).sort((a, b) => b.createdAt - a.createdAt)[0];

interface ToLineOptions {
  readonly picked: CatchUpMemory;
  readonly label: string;
  readonly circleSlug: string;
}

const toLine = ({ circleSlug, label, picked }: ToLineOptions): CatchUpLine => {
  const { provenance } = picked;
  const call = provenance?.call;

  if (provenance !== undefined && call !== undefined && call.postId !== null) {
    const seq = provenance.callSegmentSeq ?? null;

    return {
      kind: picked.kind,
      label,
      href: callRecapSegmentHref({
        callId: call.id,
        postId: call.postId,
        seq,
        source: "citation",
        teamSlug: circleSlug,
      }),
      source: "call",
      sourceLabel: callSourceLabel({
        conversationTitle: Option.getOrNull(conversationRowTitle(call.post)),
        offsetMs: provenance.callSegmentStartMs ?? null,
        title: call.title ?? null,
      }),
      sourceId: `call:${call.id}:${seq ?? "none"}`,
      text: picked.text,
    };
  }

  const postId = provenance?.postId ?? null;
  const chatMessageId = provenance?.replyId ?? null;
  const chatHref =
    chatMessageId === null
      ? null
      : chatMessagePath({ messageId: chatMessageId, teamSlug: circleSlug });

  return {
    kind: picked.kind,
    label,
    href: postId === null ? chatHref : conversationPath({ postId, teamSlug: circleSlug }),
    source: "conversation",
    sourceLabel: null,
    sourceId: provenance?.decisionId ?? postId ?? picked.id,
    text: picked.text,
  };
};

interface SelectCatchUpLinesOptions {
  readonly rows: readonly CatchUpMemory[];
  readonly nowMs: number;
  readonly circleSlug: string;
  readonly core?: boolean;
}

export const selectCatchUpLines = ({
  circleSlug,
  core = false,
  nowMs,
  rows,
}: SelectCatchUpLinesOptions): readonly CatchUpLine[] => {
  const live = rows.filter((row) => (row.validUntil ?? Number.POSITIVE_INFINITY) > nowMs);

  return CATCH_UP_GROUPS.flatMap(({ kinds, label }) => {
    const picked = core
      ? (newestOf(
          live.filter((row) => row.salience === "core"),
          kinds,
        ) ?? newestOf(live, kinds))
      : newestOf(live, kinds);

    if (picked === undefined) return [];

    return [toLine({ circleSlug, label, picked })];
  });
};

export const catchUpFingerprint = (lines: readonly CatchUpLine[]) =>
  lines.map((line) => `${line.kind}:${line.sourceId}`).join("|");
