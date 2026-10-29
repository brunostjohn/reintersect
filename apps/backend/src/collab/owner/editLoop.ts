import type { OwnedStoryContext } from "#collab/owner/types";
import type { StoryEditorsMessage } from "#collab/ownership/events";
import { Clock, Effect, Ref, Schedule } from "effect";
import { STORY_COLLAB_EDIT_SESSION_SWEEP } from "#collab/config";
import { recordEditSessions } from "#collab/owner/editSink";
import { closeLedgerSessions, withEditorMessage } from "#collab/owner/sessionLedger";

interface CloseEditSessionsOptions {
  readonly all: boolean;
}

export const recordStoryEditors = Effect.fn("collab.owner.recordEditors")(function* (
  context: OwnedStoryContext,
  message: StoryEditorsMessage,
) {
  const now = yield* Clock.currentTimeMillis;

  yield* Effect.annotateCurrentSpan({ storyId: context.storyId, blocks: message.blockIds.length });
  yield* Ref.update(context.ledger, (ledger) => withEditorMessage(ledger, { message, now }));
});

export const takeClosedEditSessions = Effect.fn("collab.owner.takeClosedEditSessions")(function* (
  context: OwnedStoryContext,
  { all }: CloseEditSessionsOptions,
) {
  const now = yield* Clock.currentTimeMillis;

  return yield* Ref.modify(context.ledger, (ledger) => closeLedgerSessions(ledger, { now, all }));
});

export const sweepEditSessions = Effect.fn("collab.owner.sweepEditSessions")(function* (
  context: OwnedStoryContext,
) {
  const sessions = yield* takeClosedEditSessions(context, { all: false });

  yield* recordEditSessions({ storyId: context.storyId, sessions });
});

export const editSessionLoop = (context: OwnedStoryContext) =>
  sweepEditSessions(context).pipe(Effect.repeat(Schedule.spaced(STORY_COLLAB_EDIT_SESSION_SWEEP)));
