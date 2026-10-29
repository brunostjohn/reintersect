import type { StoryGate } from "@reintersect/effect/schema";
import type { FlushMemberEdit, FlushTitle, FlushView, StoryCitationChange } from "#collab/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { encodeUpdate } from "#collab/owner/yjs";

interface ViewRowsOptions {
  readonly storyId: string;
  readonly token: number;
  readonly coreSeq: number;
  readonly views: ReadonlyArray<FlushView>;
}

export const upsertViews = Effect.fn("collab.flush.upsertViews")(function* ({
  storyId,
  token,
  coreSeq,
  views,
}: ViewRowsOptions) {
  const db = yield* PrismaService;

  yield* Effect.forEach(
    views,
    ({ signatureHash, gates, state, base, epoch, lensVersion, lastActiveAt }) => {
      const row = {
        gates: Array.fromIterable(gates),
        epoch,
        stateBase64: encodeUpdate(state),
        base: base.toJSON(),
        coreSeq,
        lensVersion,
        fenceToken: token,
        lastActiveAt,
      };

      return db.storyView.upsert({
        where: { storyId_signatureHash: { storyId, signatureHash } },
        create: { storyId, signatureHash, ...row },
        update: row,
      });
    },
    { discard: true },
  );
});

interface GateRowsOptions {
  readonly storyId: string;
  readonly gates: ReadonlyArray<StoryGate>;
}

export const syncGates = Effect.fn("collab.flush.syncGates")(function* ({
  storyId,
  gates,
}: GateRowsOptions) {
  const db = yield* PrismaService;

  yield* db.storyGate.deleteMany({
    where: { storyId, gate: { notIn: Array.fromIterable(gates) } },
  });
  yield* db.storyGate
    .createMany({ data: Array.map(gates, (gate) => ({ storyId, gate })), skipDuplicates: true })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(gates)));
});

interface CitationRowsOptions {
  readonly storyId: string;
  readonly organizationId: string;
  readonly changes: ReadonlyArray<StoryCitationChange>;
}

export const syncCitations = Effect.fn("collab.flush.syncCitations")(function* ({
  storyId,
  organizationId,
  changes,
}: CitationRowsOptions) {
  const db = yield* PrismaService;

  const rows = Array.flatMap(changes, ({ blockId, refs }) =>
    Array.map(refs, ({ refKind, refId }) => ({ organizationId, storyId, blockId, refKind, refId })),
  );

  yield* db.storyCitation
    .deleteMany({
      where: { storyId, blockId: { in: Array.map(changes, ({ blockId }) => blockId) } },
    })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(changes)));
  yield* db.storyCitation
    .createMany({ data: rows, skipDuplicates: true })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(rows)));
});

interface TitleMirrorOptions {
  readonly storyId: string;
  readonly title: FlushTitle;
}

export const mirrorTitle = Effect.fn("collab.flush.mirrorTitle")(function* ({
  storyId,
  title,
}: TitleMirrorOptions) {
  const db = yield* PrismaService;

  const current = yield* db.story.findUniqueOrThrow({
    where: { id: storyId },
    select: { emoji: true, title: true },
  });

  yield* db.story
    .update({
      where: { id: storyId },
      data: { emoji: title.emoji, title: title.title, titleSource: title.source },
    })
    .pipe(Effect.when(() => current.emoji !== title.emoji || current.title !== title.title));
});

interface StateStampOptions {
  readonly storyId: string;
  readonly docRevision: number;
  readonly lastMemberEdit: Option.Option<FlushMemberEdit>;
}

export const stampState = Effect.fn("collab.flush.stampState")(function* ({
  storyId,
  docRevision,
  lastMemberEdit,
}: StateStampOptions) {
  const db = yield* PrismaService;

  const row = {
    docRevision,
    ...Option.match(lastMemberEdit, {
      onNone: () => ({}),
      onSome: ({ memberId, at }) => ({ lastEditedAt: at, lastEditedByMemberId: memberId }),
    }),
  };

  yield* db.storyState.upsert({
    where: { storyId },
    create: { storyId, ...row },
    update: row,
  });
});
