import type { ChatMessage, People } from "@reintersect/chat-structuring/contract";
import type { SettledAsk } from "@reintersect/chat-structuring/status";
import type { DmAgreement, DmPair, DmPairStateSnapshot } from "./types.ts";
import { Array, Cause, Effect, Option } from "effect";
import { settledProblems } from "#circleChat/cards/gates";
import { SettledAnswerSchema } from "#circleChat/prompts/cards";
import { DM_SETTLED_PROMPT_VERSION } from "#dmExtras/constants";
import { runLoggedDmTask, UNSCOPED_DM_TASK } from "#dmExtras/taskLog";
import { dmSettledPrompt } from "./structure.ts";

export interface SettledRunOptions {
  readonly pair: DmPair;
  readonly state: DmPairStateSnapshot;
  readonly ask: SettledAsk;
  readonly messages: Array.NonEmptyReadonlyArray<ChatMessage>;
  readonly people: People;
  readonly heardMs: number;
  readonly requestKey: string;
  readonly nowMs: number;
}

export const runSettled = ({
  pair,
  state,
  ask,
  messages,
  people,
  heardMs,
  requestKey,
  nowMs,
}: SettledRunOptions) =>
  runLoggedDmTask({
    spec: {
      schema: SettledAnswerSchema,
      prompt: dmSettledPrompt({ messages, people }),
      promptName: "dm_settled",
      promptVersion: DM_SETTLED_PROMPT_VERSION,
      problems: settledProblems(messages),
    },
    context: {
      organizationId: pair.organizationId,
      task: "settled",
      scope: "dm",
      pass: "dm",
      privacy: true,
    },
    requestKey,
    subject: {
      ...UNSCOPED_DM_TASK,
      pairMemberAId: pair.memberAId,
      pairMemberBId: pair.memberBId,
      pairStateRevision: state.revision,
      input: { messages, people, ask: { ...ask, atMs: nowMs, heardThroughMs: heardMs } },
      messageIds: Array.map(messages, ({ id }) => id),
    },
  }).pipe(
    Effect.map(({ logId, result }) => ({
      ran: true,
      output: result.answer,
      logId: Option.some(logId),
    })),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("A DM settled check failed", {
        pairKey: pair.pairKey,
        cause: Cause.pretty(cause),
      }).pipe(
        Effect.as({
          ran: false,
          output: Option.none<typeof SettledAnswerSchema.Type>(),
          logId: Option.none<string>(),
        }),
      ),
    ),
  );

export const settledDecision = (passed: boolean, agreement: Option.Option<DmAgreement>) =>
  Option.match(agreement, {
    onSome: ({ candidate }) => ({
      outcome: "applied" as const,
      decision: { agreement: "agreed", proposalId: candidate.proposalId },
    }),
    onNone: () =>
      passed
        ? { outcome: "skipped" as const, decision: { agreement: "unanchored", proposalId: null } }
        : { outcome: "applied" as const, decision: { agreement: "not_agreed", proposalId: null } },
  });
