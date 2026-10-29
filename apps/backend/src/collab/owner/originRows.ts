import type { CopiedBlockOrigin, StoredBlockOrigin } from "#collab/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { STORY_COLLAB_EDITOR_IDS_CAP } from "#collab/config";
import { compactOriginPatches } from "#collab/owner/originPatches";
import { FlushBlockOrigin } from "#collab/types";

type AgentChange = Extract<FlushBlockOrigin, { readonly _tag: "AgentCreated" | "AgentUpdated" }>;

type CopiedChange = Extract<FlushBlockOrigin, { readonly _tag: "Copied" }>;

type EditorsChange = Extract<FlushBlockOrigin, { readonly _tag: "Editors" }>;

interface BlockRef {
  readonly storyId: string;
  readonly blockId: string;
}

interface PersonChangeOptions {
  readonly ref: BlockRef;
  readonly at: number;
  readonly humanAuthored: boolean;
}

interface BlockOriginRowsOptions {
  readonly storyId: string;
  readonly origins: ReadonlyArray<FlushBlockOrigin>;
}

interface HumanEdit {
  readonly lastHumanEditAt: Date | null;
  readonly lastHumanEditorIds: ReadonlyArray<string>;
}

const NO_HUMAN_EDIT: HumanEdit = { lastHumanEditAt: null, lastHumanEditorIds: [] };

export const mergeEditorIds = (front: ReadonlyArray<string>, current: ReadonlyArray<string>) =>
  Array.take(Array.dedupe([...front, ...current]), STORY_COLLAB_EDITOR_IDS_CAP);

const currentEditorIds = Effect.fn("collab.flush.currentEditorIds")(function* (ref: BlockRef) {
  const db = yield* PrismaService;

  const row = yield* db.storyBlockOrigin.findUnique({
    where: { storyId_blockId: ref },
    select: { lastHumanEditorIds: true },
  });

  return Option.map(Option.fromNullable(row), ({ lastHumanEditorIds }) => lastHumanEditorIds);
});

const requestedEdit = Effect.fn("collab.flush.requestedEdit")(function* (
  ref: BlockRef,
  change: AgentChange,
) {
  const requester = Option.fromNullable(change.requestedByMemberId);

  if (Option.isNone(requester)) return Option.none<HumanEdit>();

  const current = yield* currentEditorIds(ref);

  return Option.some<HumanEdit>({
    lastHumanEditAt: new Date(change.at),
    lastHumanEditorIds: mergeEditorIds(
      [requester.value],
      Option.getOrElse(current, Array.empty<string>),
    ),
  });
});

const createdByAgent = (change: AgentChange) =>
  change._tag === "AgentCreated"
    ? {
        createdByAgentWriteId: change.writeId,
        owner: change.requestedByMemberId === null ? ("writer" as const) : ("requested" as const),
        requestedByMemberId: change.requestedByMemberId,
      }
    : { createdByAgentWriteId: null, owner: "writer" as const, requestedByMemberId: null };

const writeAgentChange = Effect.fn("collab.flush.writeAgentChange")(function* (
  storyId: string,
  change: AgentChange,
) {
  const db = yield* PrismaService;

  const ref = { storyId, blockId: change.blockId };
  const requested = yield* requestedEdit(ref, change);
  const lastAgentEditAt = new Date(change.at);
  const human = Option.getOrElse(requested, () => NO_HUMAN_EDIT);
  const origin: StoredBlockOrigin = {
    ...createdByAgent(change),
    createdByKind: "agent",
    createdByMemberId: null,
    humanAuthored: false,
    lastHumanEditAt: human.lastHumanEditAt,
    lastHumanEditorIds: human.lastHumanEditorIds,
    lastAgentEditAt,
    lastAgentWriteId: change.writeId,
  };
  const humanUpdate = Option.match(requested, {
    onNone: () => ({}),
    onSome: (edit) => ({
      lastHumanEditAt: edit.lastHumanEditAt,
      lastHumanEditorIds: Array.fromIterable(edit.lastHumanEditorIds),
    }),
  });

  yield* db.storyBlockOrigin.upsert({
    where: { storyId_blockId: ref },
    create: {
      ...ref,
      ...origin,
      lastHumanEditorIds: Array.fromIterable(origin.lastHumanEditorIds),
    },
    update: { lastAgentEditAt, lastAgentWriteId: change.writeId, removedAt: null, ...humanUpdate },
  });

  return { blockId: change.blockId, origin };
});

const writePersonChange = Effect.fn("collab.flush.writePersonChange")(function* ({
  ref,
  at,
  humanAuthored,
}: PersonChangeOptions) {
  const db = yield* PrismaService;

  const lastHumanEditAt = new Date(at);

  yield* db.storyBlockOrigin.upsert({
    where: { storyId_blockId: ref },
    create: { ...ref, createdByKind: "person", owner: "person", humanAuthored, lastHumanEditAt },
    update: { lastHumanEditAt, removedAt: null },
  });
});

const writeRemoval = Effect.fn("collab.flush.writeRemoval")(function* (ref: BlockRef, at: number) {
  const db = yield* PrismaService;

  yield* db.storyBlockOrigin.updateMany({ where: ref, data: { removedAt: new Date(at) } });
});

const copyOrigin = Effect.fn("collab.flush.copyOrigin")(function* (
  storyId: string,
  change: CopiedChange,
) {
  const db = yield* PrismaService;

  const ref = { storyId, blockId: change.blockId };
  const source = yield* db.storyBlockOrigin.findUnique({
    where: { storyId_blockId: { storyId: change.fromStoryId, blockId: change.blockId } },
    select: {
      createdByKind: true,
      createdByMemberId: true,
      createdByAgentWriteId: true,
      owner: true,
      requestedByMemberId: true,
      humanAuthored: true,
      lastHumanEditAt: true,
      lastHumanEditorIds: true,
      lastAgentEditAt: true,
      lastAgentWriteId: true,
    },
  });

  return yield* Option.match(Option.fromNullable(source), {
    onNone: () =>
      writeAgentChange(
        storyId,
        FlushBlockOrigin.AgentCreated({
          blockId: change.blockId,
          writeId: change.writeId,
          requestedByMemberId: null,
          at: change.at,
        }),
      ),
    onSome: (origin) =>
      db.storyBlockOrigin
        .upsert({
          where: { storyId_blockId: ref },
          create: { ...ref, ...origin, removedAt: null },
          update: { ...origin, removedAt: null },
        })
        .pipe(Effect.as<CopiedBlockOrigin>({ blockId: change.blockId, origin })),
  });
});

const writeEditors = Effect.fn("collab.flush.writeEditors")(function* (
  storyId: string,
  change: EditorsChange,
) {
  const db = yield* PrismaService;

  const ref = { storyId, blockId: change.blockId };
  const current = yield* currentEditorIds(ref);

  if (Option.isNone(current)) return;

  yield* db.storyBlockOrigin.update({
    where: { storyId_blockId: ref },
    data: { lastHumanEditorIds: mergeEditorIds(change.memberIds, current.value) },
  });
  yield* Option.match(Option.fromNullable(change.createdByMemberId), {
    onNone: () => Effect.void,
    onSome: (createdByMemberId) =>
      db.storyBlockOrigin.updateMany({
        where: { ...ref, createdByKind: "person", createdByMemberId: null },
        data: { createdByMemberId },
      }),
  });
});

const NOTHING_COPIED = Option.none<CopiedBlockOrigin>();

const applyBlockOrigin = (storyId: string, change: FlushBlockOrigin) =>
  FlushBlockOrigin.$match(change, {
    AgentCreated: (agent) => writeAgentChange(storyId, agent).pipe(Effect.as(NOTHING_COPIED)),
    AgentUpdated: (agent) => writeAgentChange(storyId, agent).pipe(Effect.as(NOTHING_COPIED)),
    PersonCreated: ({ blockId, at }) =>
      writePersonChange({ ref: { storyId, blockId }, at, humanAuthored: true }).pipe(
        Effect.as(NOTHING_COPIED),
      ),
    PersonUpdated: ({ blockId, at }) =>
      writePersonChange({ ref: { storyId, blockId }, at, humanAuthored: false }).pipe(
        Effect.as(NOTHING_COPIED),
      ),
    Removed: ({ blockId, at }) =>
      writeRemoval({ storyId, blockId }, at).pipe(Effect.as(NOTHING_COPIED)),
    Copied: (copied) => copyOrigin(storyId, copied).pipe(Effect.asSome),
    Editors: (editors) => writeEditors(storyId, editors).pipe(Effect.as(NOTHING_COPIED)),
  });

export const applyBlockOrigins = Effect.fn("collab.flush.applyBlockOrigins")(function* ({
  storyId,
  origins,
}: BlockOriginRowsOptions) {
  const copied = yield* Effect.forEach(compactOriginPatches(origins), (change) =>
    applyBlockOrigin(storyId, change),
  );

  return Array.getSomes(copied);
});
