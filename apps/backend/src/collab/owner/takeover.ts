import type { FencedView, ReplayTail } from "#collab/owner/replay";
import type { OwnerStory, OwnerView } from "#collab/owner/state";
import { PrismaService } from "@reintersect/database";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { Array, Effect, Either, HashMap, Option, Schema } from "effect";
import { persistedCitationIndex } from "#collab/owner/citationIndex";
import { loadCore } from "#collab/owner/persistence";
import { replayUnclean } from "#collab/owner/replay";
import { StoryCollabSchema } from "#collab/owner/schema";
import { ownerStory } from "#collab/owner/state";
import { freshLineage, heldLineage, persistedLineage, viewRowOf } from "#collab/owner/viewRows";
import { readFragment } from "#collab/owner/yjs";
import { publishStoryOwnerEvent } from "#collab/ownership/events";
import { bumpViewEpochs } from "#collab/ownership/fence";
import { StoryNotFoundError } from "#collab/types";

export interface TakeOverOptions {
  readonly storyId: string;
  readonly token: number;
  readonly clean: boolean;
  readonly salt: string;
  readonly views: ReadonlyArray<FencedView>;
}

const loadStoryFacts = Effect.fn("collab.owner.loadStoryFacts")(function* (storyId: string) {
  const db = yield* PrismaService;

  const story = yield* db.story
    .findUnique({ where: { id: storyId }, select: { title: true, emoji: true } })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.fail(new StoryNotFoundError({ storyId })),
          onSome: Effect.succeed,
        }),
      ),
    );
  const gates = yield* db.storyGate.findMany({ where: { storyId }, select: { gate: true } });
  const origins = yield* db.storyBlockOrigin.findMany({
    where: { storyId },
    select: {
      blockId: true,
      owner: true,
      humanAuthored: true,
      lastHumanEditAt: true,
      lastAgentWriteId: true,
    },
  });
  const citations = yield* db.storyCitation.findMany({
    where: { storyId },
    select: { blockId: true, refKind: true, refId: true },
  });

  return {
    title: { emoji: story.emoji, title: story.title },
    citations: persistedCitationIndex(citations),
    gates: Array.filterMap(gates, ({ gate }) => Schema.decodeUnknownOption(StoryGateSchema)(gate)),
    origins: HashMap.fromIterable(
      Array.map(
        origins,
        ({ blockId, lastHumanEditAt, ...origin }) =>
          [
            blockId,
            {
              ...origin,
              lastHumanEditAt: Option.getOrNull(
                Option.map(Option.fromNullable(lastHumanEditAt), (at) => at.getTime()),
              ),
            },
          ] as const,
      ),
    ),
  };
});

interface BumpReplayedOptions {
  readonly story: OwnerStory;
  readonly token: number;
  readonly views: ReadonlyArray<FencedView>;
  readonly replayed: ReadonlyArray<OwnerView>;
}

export const bumpReplayed = Effect.fn("collab.owner.bumpReplayed")(function* ({
  story,
  token,
  views,
  replayed,
}: BumpReplayedOptions) {
  const { storyId } = story;
  const held = HashMap.fromIterable(
    Array.filterMap(replayed, (view) =>
      Option.map(heldLineage(view), (lineage) => [view.signature.sigHash, lineage] as const),
    ),
  );
  const lineages = Array.map(views, (view) => {
    const row = viewRowOf(view);

    return {
      row,
      fresh: Option.orElse(HashMap.get(held, row.sigHash), () =>
        Either.getRight(
          freshLineage({ story, signature: { gates: row.gates, sigHash: row.sigHash } }),
        ),
      ),
    };
  });

  yield* Effect.forEach(
    Array.filter(lineages, ({ fresh }) => Option.isNone(fresh)),
    ({ row }) =>
      Effect.logError("Moved a story view to a new epoch without state; its projection leaks", {
        storyId,
        sigHash: row.sigHash,
      }),
    { discard: true },
  );

  const bumped = yield* bumpViewEpochs({
    storyId,
    token,
    fresh: Array.filterMap(lineages, ({ row, fresh }) =>
      Option.map(fresh, (lineage) => ({
        signatureHash: row.sigHash,
        stateBase64: lineage.stateBase64,
        base: lineage.base.toJSON(),
        coreSeq: lineage.coreSeq,
      })),
    ),
  });
  const epochs = HashMap.fromIterable(
    Array.map(bumped, ({ signatureHash, epoch }) => [signatureHash, epoch] as const),
  );

  yield* publishStoryOwnerEvent({ _tag: "RoomsStale", storyId });

  return Array.map(lineages, ({ row, fresh }) => ({
    ...row,
    epoch: Option.getOrElse(HashMap.get(epochs, row.sigHash), () => row.epoch),
    persisted: Option.map(fresh, persistedLineage),
  }));
});

export const takeOver = Effect.fn("collab.owner.takeOver")(function* ({
  storyId,
  token,
  clean,
  salt,
  views,
}: TakeOverOptions) {
  const { schema } = yield* StoryCollabSchema;

  yield* Effect.annotateCurrentSpan({ storyId, clean, views: views.length });

  const facts = yield* loadStoryFacts(storyId);
  const loaded = yield* loadCore({ storyId });
  const read = readFragment({ doc: loaded.ydoc, schema });
  const empty = Either.isLeft(read) && read.left.reason === "empty";
  const core = yield* Either.match(read, {
    onLeft: (invalid) =>
      invalid.reason === "empty"
        ? Effect.orDie(Effect.fromNullable(schema.topNodeType.createAndFill()))
        : Effect.die(invalid),
    onRight: Effect.succeed,
  });
  const story = ownerStory({
    storyId,
    schema,
    salt,
    coreDoc: loaded.ydoc,
    core,
    coreSeq: loaded.updateSeq,
  });

  if (clean) {
    return {
      ...facts,
      story,
      rows: Array.map(views, viewRowOf),
      tails: Array.empty<ReplayTail>(),
      empty,
      writeMemo: loaded.writeMemo,
    };
  }

  const replayed = yield* replayUnclean({ story, token, views, origins: facts.origins });
  const rows = yield* bumpReplayed({
    story: replayed.story,
    token,
    views,
    replayed: Array.map(replayed.tails, ({ view }) => view),
  });

  return {
    ...facts,
    origins: replayed.origins,
    gates: Array.fromIterable(replayed.story.gateUniverse),
    story: replayed.story,
    rows,
    tails: replayed.tails,
    empty,
    writeMemo: loaded.writeMemo,
  };
});
