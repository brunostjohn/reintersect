import type { OwnedStoryContext } from "#collab/owner/types";
import { Effect, HashMap, Option, Ref } from "effect";
import { StoryRoomHost } from "#collab/owner/roomHost";
import { bumpViewRow, ownedRowWrite } from "#collab/owner/viewRows";
import { publishStoryOwnerEvent } from "#collab/ownership/events";
import { StoryLeakRefusedError } from "#collab/types";

interface QuarantineViewOptions {
  readonly room: string;
  readonly sigHash: string;
}

export const quarantineView = Effect.fn("collab.owner.quarantine")(function* (
  context: OwnedStoryContext,
  { room, sigHash }: QuarantineViewOptions,
) {
  const host = yield* StoryRoomHost;

  const { storyId, token } = context;
  const unbumped = (error: { readonly _tag: string }) =>
    Effect.logWarning("Couldn't move a quarantined story view to a new epoch", {
      storyId,
      sigHash,
      cause: error._tag,
    });

  yield* Effect.annotateCurrentSpan({ storyId, sigHash });
  yield* Effect.logError(
    "Refused a story view write that would leak hidden content",
    new StoryLeakRefusedError({ storyId, sigHash }),
  );
  yield* host.closeClients(room);
  yield* ownedRowWrite(
    context,
    bumpViewRow({ storyId, token, sigHash, fresh: Option.none() }),
  ).pipe(
    Effect.flatMap(({ epoch, persisted }) =>
      Ref.update(context.ledger, (ledger) => ({
        ...ledger,
        rows: HashMap.modify(ledger.rows, sigHash, (row) => ({ ...row, epoch, persisted })),
      })),
    ),
    Effect.catchTags({
      StoryNotOwnerError: unbumped,
      StoryOwnerUnavailableError: unbumped,
    }),
  );
  yield* publishStoryOwnerEvent({ _tag: "RoomsStale", storyId, rooms: [room] });
});
