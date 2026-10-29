import type { StoryReaderSignature } from "#collab/auth/access";
import { PrismaService } from "@reintersect/database";
import { checkViewSafe } from "@reintersect/story-doc";
import { StoryNodeJsonSchema } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Effect, Either, Option, Schema } from "effect";
import { StoryCollabSchema } from "#collab/owner/schema";
import { StoryOwnerRegistry } from "#collab/ownership/registry";
import { StoryOwnerRouter } from "#collab/ownership/router";
import { StoryLeakRefusedError, StoryOwnerUnavailableError } from "#collab/types";
import { DbError } from "#errors/index";

export interface StorySnapshotDocOptions {
  readonly storyId: string;
  readonly signature: StoryReaderSignature;
}

const snapshotSource = Effect.fn("collab.auth.snapshotSource")(function* ({
  storyId,
  signature,
}: StorySnapshotDocOptions) {
  const registry = yield* StoryOwnerRegistry;
  const router = yield* StoryOwnerRouter;
  const db = yield* PrismaService;

  const request = { gates: signature.gates };
  const owned = yield* registry.owned(storyId);

  if (Option.isSome(owned)) return (yield* owned.value.read(request)).doc;

  const row = yield* db.storyView
    .findUnique({
      where: { storyId_signatureHash: { storyId, signatureHash: signature.sigHash } },
      select: { base: true, coreSeq: true, doc: { select: { updateSeq: true } } },
    })
    .pipe(
      Effect.catchTag("PrismaConnectionError", () =>
        Effect.fail(new DbError({ message: "Failed to load the story view" })),
      ),
    );
  const stored = Option.fromNullable(row);
  const fresh = Option.filter(stored, (view) => view.coreSeq === view.doc.updateSeq);
  const persisted = Option.flatMap(fresh, ({ base }) => Option.fromNullable(base));

  yield* Effect.annotateCurrentSpan({
    storyId,
    "story.snapshot.source": Option.isSome(persisted) ? "view" : "owner",
    "story.snapshot.stale_view": Option.isSome(stored) && Option.isNone(fresh),
  });

  if (Option.isSome(persisted)) return persisted.value;

  const { doc } = yield* router
    .readStory(storyId, { _tag: "ReadStory", request })
    .pipe(
      Effect.catchTag("StoryViewStaleError", () =>
        Effect.fail(new StoryOwnerUnavailableError({ storyId, reason: "unreachable" })),
      ),
    );

  return doc;
});

export const storySnapshotDoc = Effect.fn("collab.auth.snapshotDoc")(function* (
  options: StorySnapshotDocOptions,
) {
  const { schema } = yield* StoryCollabSchema;

  const { storyId, signature } = options;
  const source = yield* snapshotSource(options);
  const viewSignature = { gates: new Set(signature.gates), sigHash: signature.sigHash };
  const safe = Either.flatMap(
    Either.try(() => schema.nodeFromJSON(source)),
    (node) => Either.map(checkViewSafe(node, { schema, signature: viewSignature }), () => node),
  );

  if (Either.isLeft(safe)) {
    const refused = new StoryLeakRefusedError({ storyId, sigHash: signature.sigHash });

    yield* Effect.logError("Refused a story snapshot that would leak hidden content", refused);

    return yield* refused;
  }

  return yield* Effect.orDie(Schema.decodeUnknown(StoryNodeJsonSchema)(safe.right.toJSON()));
});
