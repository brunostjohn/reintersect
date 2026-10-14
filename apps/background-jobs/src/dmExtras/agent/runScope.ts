import type { ConversationType } from "@reintersect/database";
import type { PairAudience } from "#ai/tools/audience";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Schema } from "effect";
import { loadAgentPromptContext } from "#ai/preparePrompts";
import { Audience } from "#ai/tools/audience";
import { pairFromMembers } from "#dmExtras/pair";
import { DM_RUN_AGENTS } from "./runGate.ts";
import { sharedCircleIds } from "./sharedCircles.ts";

export const DirectRunUnconfirmedReason = Schema.Literal(
  "turn_missing",
  "not_a_participant",
  "agent_not_allowed",
);

export class DirectRunUnconfirmedError extends Schema.TaggedError<DirectRunUnconfirmedError>()(
  "DirectRunUnconfirmedError",
  { conversationId: Schema.String, reason: DirectRunUnconfirmedReason },
) {}

export interface DirectRunScope {
  readonly audience: PairAudience;
}

export interface ResolveDirectRunOptions {
  readonly conversationId: string;
  readonly directMessageId: string | null;
  readonly conversationType: ConversationType;
  readonly member: { readonly memberId: string; readonly orgId: string };
}

export const resolveDirectRun = Effect.fn("dmExtras.agent.resolveDirectRun")(function* ({
  conversationId,
  directMessageId,
  conversationType,
  member,
}: ResolveDirectRunOptions) {
  const db = yield* PrismaService;

  if (directMessageId === null) return Option.none<DirectRunScope>();

  const unconfirmed = (reason: typeof DirectRunUnconfirmedReason.Type) =>
    Effect.die(new DirectRunUnconfirmedError({ conversationId, reason }));

  if (!Array.contains(DM_RUN_AGENTS, conversationType)) {
    return yield* unconfirmed("agent_not_allowed");
  }

  const turn = yield* db.dmAgentTurn
    .findUnique({
      where: { runConversationId: conversationId },
      select: {
        organizationId: true,
        fromMemberId: true,
        toMemberId: true,
        sourceMessageId: true,
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(turn)) return yield* unconfirmed("turn_missing");

  const { organizationId, fromMemberId, toMemberId, sourceMessageId } = turn.value;

  if (
    organizationId !== member.orgId ||
    !Array.contains([fromMemberId, toMemberId], member.memberId)
  ) {
    return yield* unconfirmed("not_a_participant");
  }

  const pair = pairFromMembers(fromMemberId, toMemberId, organizationId);
  const allowedCircleIds = yield* sharedCircleIds(pair);

  yield* Effect.annotateCurrentSpan({
    "gen_ai.conversation.id": conversationId,
    "dm_agent.run_shared_circles": allowedCircleIds.length,
  });

  return Option.some<DirectRunScope>({
    audience: Audience.Pair({
      memberIds: [pair.memberAId, pair.memberBId],
      allowedCircleIds,
      sourceMessageId,
    }),
  });
});

const DIRECT_RUN_PROMPT_SECTION = [
  "## This run",
  "This run was started by mentioning Reintersect in a direct message between two people, and both of them read everything you write here.",
  "Your Reintersect tools reach only what both of them can see: their direct messages with each other, which you read with ReadDirectMessages, the circles both of them are in, and what the workspace shares with everyone. When a tool refuses something, accept the refusal and never try to reach the same content another way.",
  "You cannot open a repository, run code or change what is remembered in this run. When the work needs one of those, say so plainly.",
].join("\n");

interface DirectRunPromptFields {
  readonly codingEnabled: boolean;
  readonly compiledPrompt: string;
}

export const directRunPrompt = <Prompt extends DirectRunPromptFields>(
  directRun: Option.Option<DirectRunScope>,
  prompt: Prompt,
) =>
  Option.match(directRun, {
    onNone: () => prompt,
    onSome: () => ({
      ...prompt,
      codingEnabled: false,
      compiledPrompt: `${prompt.compiledPrompt}\n\n${DIRECT_RUN_PROMPT_SECTION}`,
    }),
  });

type AgentPromptContext = Effect.Effect.Success<ReturnType<typeof loadAgentPromptContext>>;

export interface DirectRunPromptContextOptions {
  readonly directRun: Option.Option<DirectRunScope>;
  readonly loaded: AgentPromptContext;
  readonly chatId: string;
  readonly memberId: string;
}

export const directRunPromptContext = ({
  directRun,
  loaded,
  chatId,
  memberId,
}: DirectRunPromptContextOptions) =>
  Option.match(directRun, {
    onNone: () => Effect.succeed(loaded),
    onSome: ({ audience }) =>
      loadAgentPromptContext({ chatId, memberId, onlyCircleIds: audience.allowedCircleIds }),
  });
