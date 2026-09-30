import type { CallDoItWire } from "@reintersect/effect/schema";
import { EXECUTE_SYSTEM_EVENT_KIND, PrismaService } from "@reintersect/database";
import { readDoIts, shareDoIt, updateDoIt } from "@reintersect/effect/calls";
import { ExecuteSystemEventDataSchema } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { RELAY_CALL_DO_IT_JOB_ID } from "#services/callDoItScheduling";

export const CALL_DO_IT_SUMMARY_MAX_CHARS = 280;

const StoredMessage = Schema.Struct({ parts: Schema.Array(Schema.Unknown) });

const TextPart = Schema.Struct({ type: Schema.Literal("text"), text: Schema.String });

const decodeStoredMessage = Schema.decodeUnknownOption(StoredMessage);

const decodeTextPart = Schema.decodeUnknownOption(TextPart);

const decodeExecuteData = Schema.decodeUnknownOption(ExecuteSystemEventDataSchema);

export const callDoItSummary = (message: unknown) =>
  pipe(
    decodeStoredMessage(message),
    Option.map(({ parts }) =>
      Array.filterMap(parts, (part) => Option.map(decodeTextPart(part), ({ text }) => text)),
    ),
    Option.map((texts) => texts.join(" ").replace(/\s+/g, " ").trim()),
    Option.filter((summary) => summary.length > 0),
    Option.map((summary) => summary.slice(0, CALL_DO_IT_SUMMARY_MAX_CHARS)),
  );

const finishedAs = (hasError: boolean, summary: Option.Option<string>) =>
  hasError || Option.isNone(summary) ? ("failed" as const) : ("done" as const);

export const RelayCallDoIt = createJob({
  id: RELAY_CALL_DO_IT_JOB_ID,
  payload: Schema.Struct({ conversationId: Schema.String, assistantMessageId: Schema.String }),
  run: Effect.fn("jobs.relayCallDoIt")(function* ({ conversationId, assistantMessageId }) {
    const db = yield* PrismaService;
    const analytics = yield* AnalyticsService;

    const event = yield* db.memberAgentConversationSystemEvent.findFirst({
      where: { conversationId, kind: EXECUTE_SYSTEM_EVENT_KIND },
      select: {
        data: true,
        conversation: {
          select: {
            memberId: true,
            organizationId: true,
            hasError: true,
            member: { select: { userId: true } },
          },
        },
      },
    });
    const window = pipe(
      Option.fromNullable(event),
      Option.flatMap(({ data }) => decodeExecuteData(data)),
      Option.flatMapNullable((data) => data.call),
    );

    if (event === null || Option.isNone(window)) return;

    const { callId, echoId } = window.value;
    const call = yield* db.call.findUnique({
      where: { id: callId },
      select: { id: true, status: true, roomName: true, teamId: true },
    });

    if (call === null || call.status !== "live") {
      yield* Effect.logInfo("Skipped a Do it relay for a call that is no longer live", { callId });

      return;
    }

    const current = Array.findFirst(
      yield* readDoIts(callId),
      (doIt) =>
        doIt.echoId === echoId &&
        doIt.conversationId === conversationId &&
        doIt.state === "running",
    );

    if (Option.isNone(current)) return;

    const message = yield* db.memberAgentConversationAssistantMessage.findFirst({
      where: { id: assistantMessageId, conversationId },
      select: { message: true },
    });
    const summary = Option.flatMap(Option.fromNullable(message), ({ message: stored }) =>
      callDoItSummary(stored),
    );
    const outcome = finishedAs(event.conversation.hasError, summary);
    const finishedAt = new Date(yield* Clock.currentTimeMillis);
    const finished: CallDoItWire = {
      ...current.value,
      state: outcome,
      summary: outcome === "done" ? Option.getOrNull(summary) : null,
      finishedAt,
    };

    yield* shareDoIt({ call, doIt: finished });
    yield* updateDoIt({ callId, echoId, update: () => finished });
    yield* analytics
      .forSubject({
        memberId: event.conversation.memberId,
        orgId: event.conversation.organizationId,
        userId: event.conversation.member.userId,
        circleId: call.teamId,
      })
      .capture("call_do_it_finished", {
        $insert_id: `doit-${conversationId}`,
        call_id: callId,
        outcome,
        seconds: Math.max(
          0,
          Math.round((finishedAt.getTime() - current.value.startedAt.getTime()) / 1000),
        ),
      });
  }),
});
