import type { DraftResolver, FakeStructuringEvent } from "@reintersect/chat-structuring";
import type { ReplayState, ReplayStepContext, ReplayWorld } from "#circleChat/replay/types";
import { createId } from "@paralleldrive/cuid2";
import { foldStructuringDraft, isEmptyDraft } from "@reintersect/chat-structuring";
import { STRONG_PROPOSAL_MIN } from "@reintersect/chat-structuring/status";
import { circleChatSystemMutators } from "@reintersect/zero/mutations";
import { Effect, HashSet, Option, Ref } from "effect";
import { withCircleChatHooks } from "#circleChat/hooks";
import { replayMember, sentMessage } from "#circleChat/replay/state";
import { runReplayMutation } from "#circleChat/replay/transaction";

interface ResolverContext {
  readonly state: ReplayState;
  readonly world: ReplayWorld;
  readonly atMs: number;
}

const replayResolver = ({ state, world, atMs }: ResolverContext): DraftResolver => ({
  sent: (messageId) => sentMessage(state, messageId),
  filedOnSend: (messageId) => HashSet.has(state.filedOnSend, messageId),
  person: (personId) => Option.map(replayMember(world, personId), ({ ctx }) => ctx.memberId),
  conversationId: () => createId(),
  changeId: () => createId(),
  evidenceAt: () => atMs,
  agreedScore: () => STRONG_PROPOSAL_MIN,
});

export const replayStructuring = Effect.fn("chatReplay.structure")(function* (
  step: ReplayStepContext,
  events: ReadonlyArray<FakeStructuringEvent>,
) {
  const state = yield* Ref.get(step.state);

  const draft = foldStructuringDraft({
    events,
    resolver: replayResolver({ state, world: step.world, atMs: step.atMs }),
    conversations: state.conversations,
    revisions: state.revisions,
  });

  if (isEmptyDraft(draft)) return;

  yield* runReplayMutation(
    circleChatSystemMutators.applyStructuring
      .effect({
        args: {
          teamId: step.world.teamId,
          requestKey: `chat-replay:${createId()}`,
          newConversations: draft.newConversations,
          placements: draft.placements,
          cardUpdates: draft.cardUpdates,
          phaseChanges: draft.phaseChanges,
        },
        ctx: step.world.admin,
      })
      .pipe(withCircleChatHooks),
    step.world.options.deferred,
  );
  yield* Ref.update(step.state, (current) => ({
    ...current,
    conversations: draft.conversations,
    revisions: draft.revisions,
  }));
});
