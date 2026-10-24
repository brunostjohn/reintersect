import type { AgentCall } from "#ai/calls/index";
import type { AgentMessageAccess, AgentMessageInput } from "./types.ts";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, HashMap, Match, Option, pipe, Schema, String } from "effect";
import { agentCallsOf, callListLine, loadAgentCallRows, readableCallsWhere } from "#ai/calls/index";
import { ToolAudience } from "#ai/tools/audience";

const CallSystemData = Schema.Struct({ type: Schema.Literal("call"), phase: Schema.String });

const MoveSystemData = Schema.Struct({
  type: Schema.Literal("moveRequest", "moveLink"),
  messageCount: Schema.Int,
  postId: Schema.optional(Schema.String),
});

const LIST_MARKER = "- ";

const messagesLabel = (count: number) => (count === 1 ? "1 message" : `${count} messages`);

const callPhase = (row: AgentMessageInput) =>
  Option.match(Schema.decodeUnknownOption(CallSystemData)(row.systemData), {
    onNone: () => "Call",
    onSome: ({ phase }) => `Call ${phase}`,
  });

const callLine = (row: AgentMessageInput, calls: HashMap.HashMap<string, AgentCall>) =>
  pipe(
    Option.fromNullable(row.callId),
    Option.flatMap((callId) => HashMap.get(calls, callId)),
    Option.match({
      onNone: () => `${callPhase(row)}.`,
      onSome: (call) => {
        const line = callListLine(call);

        return `${callPhase(row)}: ${String.startsWith(LIST_MARKER)(line) ? line.slice(LIST_MARKER.length) : line}`;
      },
    }),
  );

const moveLine = (row: AgentMessageInput) =>
  Option.match(Schema.decodeUnknownOption(MoveSystemData)(row.systemData), {
    onNone: () => "Reintersect posted a notice in this conversation.",
    onSome: ({ type, messageCount, postId }) =>
      Match.value(type).pipe(
        Match.when(
          "moveRequest",
          () => `Asked to move ${messagesLabel(messageCount)} from here into a circle.`,
        ),
        Match.when("moveLink", () => {
          const target = Option.match(Option.fromNullable(postId), {
            onNone: () => "a circle",
            onSome: (id) => `conversation ${id}`,
          });

          return `Moved ${messagesLabel(messageCount)} from here into ${target}.`;
        }),
        Match.exhaustive,
      ),
  });

const loadCalls = Effect.fn("ai.agentMessages.directCalls")(function* (
  callIds: ReadonlyArray<string>,
) {
  if (!Array.isNonEmptyReadonlyArray(callIds)) return HashMap.empty<string, AgentCall>();

  const readable = yield* readableCallsWhere;
  const rows = yield* loadAgentCallRows({
    where: { ...readable, id: { in: [...callIds] } },
    take: callIds.length,
  });
  const calls = yield* agentCallsOf(rows);

  return HashMap.fromIterable(Array.map(calls, (call) => [call.id, call] as const));
});

interface LoadOneLinersOptions {
  readonly rows: ReadonlyArray<AgentMessageInput>;
  readonly access: AgentMessageAccess;
}

export const loadOneLiners = Effect.fn("ai.agentMessages.oneLiners")(function* ({
  rows,
  access,
}: LoadOneLinersOptions) {
  const callIds = pipe(
    Array.filter(rows, ({ kind }) => kind === "call"),
    Array.filterMap(({ callId }) => Option.fromNullable(callId)),
    Array.dedupe,
  );
  const calls = yield* Option.match(access.viewer, {
    onNone: () => Effect.succeed(HashMap.empty<string, AgentCall>()),
    onSome: (viewer) =>
      loadCalls(callIds).pipe(
        Effect.provideService(CurrentUser, viewer),
        Effect.provideService(ToolAudience, access.audience),
      ),
  });

  return HashMap.fromIterable(
    Array.filterMap(rows, (row) =>
      Match.value(row.kind).pipe(
        Match.when("call", () => Option.some([row.id, callLine(row, calls)] as const)),
        Match.whenOr("system", "moveLink", () => Option.some([row.id, moveLine(row)] as const)),
        Match.orElse(() => Option.none()),
      ),
    ),
  );
});
