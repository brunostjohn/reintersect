import type { JSONContent } from "@tiptap/core";
import type { RunEnd } from "./runEnd";
import type { CircleAgentRunReport } from "./types";
import { EXECUTE_SYSTEM_EVENT_KIND, PrismaService } from "@reintersect/database";
import {
  ExecuteSystemEventDataSchema,
  getAgentConversationPermalink,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { EXECUTE_TITLE_PREFIX } from "@reintersect/zero/mutations";
import { Effect, Option, pipe, Schema, String } from "effect";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import { personLabel } from "#ai/execute/text";
import { loadRunRecords } from "./records";
import { RUN_REPORT_BRIEF_MAX_CHARS, RUN_REPORT_FINAL_MESSAGE_MAX_CHARS } from "./types";

const ELLIPSIS = "…";

export const clipRunText = (text: string, max: number) =>
  text.length <= max ? text : `${String.trimEnd(text.slice(0, max - 1))}${ELLIPSIS}`;

export const runLink = (runId: string) =>
  getAgentConversationPermalink({ origin: appUrl, conversationId: runId });

export const runTask = (title: string | null) =>
  pipe(
    Option.fromNullable(title),
    Option.map((value) =>
      value.startsWith(EXECUTE_TITLE_PREFIX) ? value.slice(EXECUTE_TITLE_PREFIX.length) : value,
    ),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
  );

const presentText = (text: string) =>
  Option.filter(Option.some(String.trim(text)), String.isNonEmpty);

export const runBrief = Effect.fn("circleAgent.runReport.brief")(function* (runId: string) {
  const db = yield* PrismaService;

  const event = yield* db.memberAgentConversationSystemEvent.findFirst({
    where: { conversationId: runId, kind: EXECUTE_SYSTEM_EVENT_KIND },
    orderBy: { createdAt: "asc" },
    select: { data: true },
  });

  return pipe(
    Option.fromNullable(event),
    Option.flatMap(({ data }) => Schema.decodeUnknownOption(ExecuteSystemEventDataSchema)(data)),
    Option.flatMap(({ note }) => Option.fromNullable(note)),
    Option.map((note) => agentDocToMarkdown(note as JSONContent)),
    Option.flatMap(presentText),
    Option.map((brief) => clipRunText(brief, RUN_REPORT_BRIEF_MAX_CHARS)),
  );
});

export const loadRunReportMaterial = Effect.fn("circleAgent.runReport.material")(function* (
  end: RunEnd,
) {
  const db = yield* PrismaService;

  const [brief, { changes, referenced }, owner] = yield* Effect.all(
    [
      runBrief(end.runId),
      loadRunRecords(end.runId),
      db.member.findUnique({
        where: { id: end.ownerMemberId },
        select: { user: { select: { firstName: true, lastName: true } } },
      }),
    ],
    { concurrency: "unbounded" },
  );

  return {
    runId: end.runId,
    link: runLink(end.runId),
    task: Option.getOrElse(runTask(end.title), () => ""),
    brief,
    outcome: end.outcome,
    outcomeSentence: end.sentence,
    finalMessage: Option.map(Option.flatMap(end.finalMessage, presentText), (text) =>
      clipRunText(text, RUN_REPORT_FINAL_MESSAGE_MAX_CHARS),
    ),
    changes,
    referenced,
    waitingOn: end.waitingOn,
    starter: {
      memberId: end.ownerMemberId,
      name: Option.match(Option.fromNullable(owner), {
        onNone: () => "",
        onSome: ({ user }) => personLabel(user),
      }),
    },
  } satisfies CircleAgentRunReport;
});
