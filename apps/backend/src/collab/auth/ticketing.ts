import type { StoryAccessOptions, StoryReaderSignature } from "#collab/auth/access";
import type { StoryClientEditor } from "#collab/auth/rpc";
import type { CollabActor } from "#collab/host/hocuspocus";
import { LENS_VERSION } from "@reintersect/story-doc";
import { STORY_REQUIRED_EDITOR_GUARDS } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Clock, Effect, HashSet, Option } from "effect";
import { StoryAccess } from "#collab/auth/access";
import { mintStoryCollabTicket } from "#collab/auth/ticket";
import { configuredTicketSecret, STORY_COLLAB_TICKET_SECRET_MISSING } from "#collab/config";
import { StoryCollabSchema } from "#collab/owner/schema";
import { ensureStoryDoc } from "#collab/ownership/fence";
import { StoryOwnerRegistry } from "#collab/ownership/registry";
import { StoryOwnerRouter } from "#collab/ownership/router";
import { StoryOwnerUnavailableError } from "#collab/types";
import { DbError } from "#errors/index";

export const editorIsCurrent = (editor: StoryClientEditor, fingerprint: string) => {
  const installed = HashSet.fromIterable(editor.editorGuards);

  return (
    editor.schemaFingerprint === fingerprint &&
    Array.every(STORY_REQUIRED_EDITOR_GUARDS, (guard) => HashSet.has(installed, guard))
  );
};

export const storyReaderSignature = Effect.fn("collab.auth.readerSignature")(function* (
  options: StoryAccessOptions,
) {
  const access = yield* StoryAccess;
  const { fingerprint } = yield* StoryCollabSchema;

  const { storyId } = options;
  const unprepared = () =>
    Effect.fail(new DbError({ message: "Failed to prepare the story document" }));

  yield* access.canOpen(options);

  return yield* access.signature(options).pipe(
    Effect.catchTag("StoryNotFoundError", () =>
      ensureStoryDoc({ storyId, lensVersion: LENS_VERSION, schemaFingerprint: fingerprint }).pipe(
        Effect.catchTags({
          PrismaConnectionError: unprepared,
          PrismaTransactionConflictError: unprepared,
          PrismaUniqueConstraintError: unprepared,
          PrismaRelatedRecordNotFoundError: unprepared,
          PrismaDbConstraintError: unprepared,
          PrismaValueTooLongError: unprepared,
          PrismaValueOutOfRangeError: unprepared,
          PrismaMissingRequiredValueError: unprepared,
          PrismaInputValidationError: unprepared,
        }),
        Effect.zipRight(access.invalidateStory(storyId)),
        Effect.zipRight(access.signature(options)),
      ),
    ),
  );
});

export interface MintCollabTicketOptions {
  readonly storyId: string;
  readonly actor: CollabActor;
  readonly signature: StoryReaderSignature;
}

export const mintCollabTicket = Effect.fn("collab.auth.mintTicket")(function* ({
  storyId,
  actor,
  signature,
}: MintCollabTicketOptions) {
  const registry = yield* StoryOwnerRegistry;
  const router = yield* StoryOwnerRouter;
  const { fingerprint } = yield* StoryCollabSchema;

  const configured = yield* configuredTicketSecret;

  if (Option.isNone(configured)) {
    yield* Effect.logWarning(STORY_COLLAB_TICKET_SECRET_MISSING);

    return yield* new StoryOwnerUnavailableError({ storyId, reason: "unreachable" });
  }
  if (yield* registry.draining) {
    return yield* new StoryOwnerUnavailableError({ storyId, reason: "unreachable" });
  }

  const { room } = yield* router.ensureView(storyId, { _tag: "EnsureView", signature }).pipe(
    Effect.catchTags({
      StoryViewStaleError: () =>
        Effect.fail(new StoryOwnerUnavailableError({ storyId, reason: "unreachable" })),
      StoryLeakRefusedError: () =>
        Effect.fail(new StoryOwnerUnavailableError({ storyId, reason: "unreachable" })),
    }),
  );
  const now = yield* Clock.currentTimeMillis;

  yield* Effect.annotateCurrentSpan({ storyId, sigHash: signature.sigHash });

  return {
    room,
    ...mintStoryCollabTicket({
      secret: configured.value,
      now,
      storyId,
      memberId: actor.memberId,
      organizationId: actor.organizationId,
      userId: actor.userId,
      room,
      schemaFingerprint: fingerprint,
    }),
  };
});
