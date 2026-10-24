import type { TypingScope } from "@reintersect/effect/schema";
import type { AgentTypingTarget } from "@reintersect/effect/services/agentTyping";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import {
  dropAgentTyping,
  holdAgentTyping,
  refreshAgentTyping,
} from "@reintersect/effect/services/agentTyping";
import { Array, Duration, Effect, Exit, Fiber, Option, Schedule } from "effect";

export const AGENT_TYPING_HEARTBEAT = Duration.seconds(3);

export interface AgentTypingTurn {
  readonly postId: string;
  readonly threadRootId: string | null;
}

export interface AgentTypingScopesOptions extends AgentTypingTurn {
  readonly chatTeamId: Option.Option<string>;
}

export interface AgentTypingOptions {
  readonly scopes: Array.NonEmptyReadonlyArray<TypingScope>;
  readonly orgId: string;
  readonly connectionId: string;
}

export interface DirectAgentTypingOptions {
  readonly memberIds: readonly [string, string];
  readonly orgId: string;
  readonly turnId: string;
}

export const agentTypingScope = ({ postId, threadRootId }: AgentTypingTurn) =>
  Option.match(Option.fromNullable(threadRootId), {
    onNone: () => ({ kind: "post", postId }) satisfies TypingScope,
    onSome: (commentId) => ({ kind: "reply", postId, commentId }) satisfies TypingScope,
  });

export const agentTypingScopes = ({ chatTeamId, ...turn }: AgentTypingScopesOptions) =>
  Option.match(chatTeamId, {
    onNone: () => Array.make(agentTypingScope(turn)),
    onSome: (teamId) =>
      Array.make({ kind: "circle", teamId } satisfies TypingScope, agentTypingScope(turn)),
  });

const holdWithHeartbeat = (target: AgentTypingTarget) =>
  holdAgentTyping(target).pipe(
    Effect.flatMap((held) =>
      Effect.when(
        refreshAgentTyping(target).pipe(
          Effect.delay(AGENT_TYPING_HEARTBEAT),
          Effect.repeat(Schedule.forever),
          Effect.interruptible,
          Effect.fork,
        ),
        () => held,
      ),
    ),
  );

const typingWhile =
  (target: AgentTypingTarget) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.acquireUseRelease(
      holdWithHeartbeat(target),
      () => effect,
      (heartbeat) =>
        Option.match(heartbeat, {
          onNone: () => Effect.void,
          onSome: (fiber) => Fiber.interrupt(fiber).pipe(Effect.zipRight(dropAgentTyping(target))),
        }),
    );

export const typingUntilHandOff =
  (target: AgentTypingTarget) =>
  <E, R>(effect: Effect.Effect<boolean, E, R>) =>
    Effect.acquireUseRelease(
      holdWithHeartbeat(target),
      () => effect,
      (heartbeat, exit) =>
        Effect.transposeMapOption(heartbeat, (fiber) => Fiber.interrupt(fiber)).pipe(
          Effect.zipRight(
            Exit.match(exit, {
              onFailure: () => Effect.void,
              onSuccess: (handedOff) =>
                Effect.if(handedOff, {
                  onTrue: () => refreshAgentTyping(target),
                  onFalse: () => dropAgentTyping(target),
                }),
            }),
          ),
        ),
    );

export const withAgentTyping = (options: AgentTypingOptions) =>
  typingWhile({ ...options, scopeSelfId: CIRCLE_AGENT_ACTOR_ID });

export const withDirectAgentTyping = ({
  memberIds: [left, right],
  orgId,
  turnId,
}: DirectAgentTypingOptions) =>
  typingWhile({
    scopes: [{ kind: "message", memberId: left }],
    scopeSelfId: right,
    orgId,
    connectionId: turnId,
  });
