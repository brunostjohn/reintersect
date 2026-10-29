import type { Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import type {
  AttachRoomOptions,
  OwnedLedger,
  OwnedStoryContext,
  RoomOptions,
  ViewRow,
} from "#collab/owner/types";
import {
  Effect,
  Either,
  FiberSet,
  HashMap,
  HashSet,
  MutableRef,
  Option,
  pipe,
  Queue,
  Ref,
  Schema,
} from "effect";
import * as Y from "yjs";
import { LOAD_ORIGIN } from "#collab/host/origins";
import { quarantineView } from "#collab/owner/quarantine";
import { type OpenedRoom, StoryRoomHost } from "#collab/owner/roomHost";
import { RegisterViewResult } from "#collab/owner/state";
import { bumpViewRow, freshLineage, ownedRowWrite } from "#collab/owner/viewRows";
import { registerView, viewDirtyMarker } from "#collab/owner/views";
import { decodeUpdate } from "#collab/owner/yjs";
import { StoryRoomSchema } from "#collab/room";
import {
  StoryLeakRefusedError,
  StoryOwnerUnavailableError,
  StoryViewStaleError,
} from "#collab/types";

interface AttachOptions extends AttachRoomOptions {
  readonly pinned: boolean;
}

interface RefuseRegistrationOptions {
  readonly room: string;
  readonly row: ViewRow;
  readonly result: RegisterViewResult;
}

interface KeepReleaseOptions {
  readonly room: string;
  readonly opened: OpenedRoom;
}

interface SeedOptions {
  readonly schema: ProseMirrorSchema;
  readonly row: ViewRow;
  readonly doc: Y.Doc;
}

export const currentRowOf = (storyId: string, ledger: OwnedLedger, room: string) =>
  pipe(
    Schema.decodeUnknownOption(StoryRoomSchema)(room),
    Option.filter((parsed) => parsed.storyId === storyId),
    Option.flatMap((parsed) =>
      Option.filter(
        HashMap.get(ledger.rows, parsed.sigHash),
        ({ epoch }) => epoch === parsed.epoch,
      ),
    ),
  );

const seedPersisted = ({ schema, row, doc }: SeedOptions) =>
  Option.flatMap(row.persisted, ({ stateBase64, base, lensVersion }) =>
    Either.getRight(
      Either.try(() => {
        const node = schema.nodeFromJSON(base);

        Y.applyUpdate(doc, Either.getOrThrow(decodeUpdate(stateBase64)), LOAD_ORIGIN);

        return { base: node, lensVersion };
      }),
    ),
  );

const refuseRegistration = Effect.fn("collab.owner.refuseRegistration")(function* (
  context: OwnedStoryContext,
  { room, row, result }: RefuseRegistrationOptions,
) {
  const { storyId, token } = context;

  if (result._tag === "LeakRefused") {
    yield* quarantineView(context, { room, sigHash: row.sigHash });

    return yield* new StoryLeakRefusedError({ storyId, sigHash: row.sigHash });
  }

  const { story } = yield* Ref.get(context.ledger);
  const fresh = Either.getRight(
    freshLineage({ story, signature: { gates: row.gates, sigHash: row.sigHash } }),
  );
  const bumped = yield* ownedRowWrite(
    context,
    bumpViewRow({ storyId, token, sigHash: row.sigHash, fresh }),
  );

  yield* Ref.update(context.ledger, (ledger) => ({
    ...ledger,
    rows: HashMap.set(ledger.rows, row.sigHash, { ...row, ...bumped }),
  }));

  return yield* new StoryViewStaleError({ storyId, room });
});

const keepRelease = (context: OwnedStoryContext, { room, opened }: KeepReleaseOptions) =>
  Ref.modify(context.ledger, (current) =>
    Option.match(
      Option.filter(
        HashMap.get(current.rooms, room),
        ({ doc, release }) => doc === opened.doc && Option.isNone(release),
      ),
      {
        onNone: () => [false, current] as const,
        onSome: (handle) =>
          [
            true,
            {
              ...current,
              rooms: HashMap.set(current.rooms, room, {
                ...handle,
                release: Option.some(opened.release),
              }),
            },
          ] as const,
      },
    ),
  ).pipe(Effect.flatMap((kept) => opened.release.pipe(Effect.unless(() => kept))));

const openDirect = (context: OwnedStoryContext, room: string) =>
  Effect.flatMap(StoryRoomHost, (host) =>
    host
      .open(room)
      .pipe(
        Effect.catchTag("StoryRoomOpenError", () =>
          Effect.fail(
            new StoryOwnerUnavailableError({ storyId: context.storyId, reason: "unreachable" }),
          ),
        ),
      ),
  );

const pinRoom = Effect.fn("collab.owner.pinRoom")(function* (
  context: OwnedStoryContext,
  { room }: RoomOptions,
) {
  const opened = yield* openDirect(context, room);

  yield* keepRelease(context, { room, opened });
});

export const attachRoom = Effect.fn("collab.owner.attachRoom")(function* (
  context: OwnedStoryContext,
  { room, doc, pinned }: AttachOptions,
) {
  const { storyId } = context;

  const ledger = yield* Ref.get(context.ledger);

  if (Option.exists(HashMap.get(ledger.rooms, room), (handle) => handle.doc === doc)) return;

  const row = yield* Option.match(currentRowOf(storyId, ledger, room), {
    onNone: () => Effect.fail(new StoryViewStaleError({ storyId, room })),
    onSome: Effect.succeed,
  });
  const persisted = yield* Effect.sync(() => seedPersisted({ schema: context.schema, row, doc }));
  const marker = viewDirtyMarker(() => {
    MutableRef.update(context.ingressDirty, HashSet.add(row.sigHash));
    Queue.unsafeOffer(context.wake, undefined);
  });

  yield* Effect.sync(() => doc.on("update", marker));

  const result = yield* Ref.modify(context.ledger, (current) => {
    const registration = registerView({
      story: current.story,
      room,
      epoch: row.epoch,
      signature: { gates: new Set(row.gates), sigHash: row.sigHash },
      ydoc: doc,
      persisted,
    });
    const handle = {
      room,
      sigHash: row.sigHash,
      doc,
      marker,
      release: Option.none(),
      absentSince: Option.none(),
    };

    return RegisterViewResult.$match(registration, {
      Registered: ({ story }) =>
        [
          registration,
          { ...current, story, rooms: HashMap.set(current.rooms, room, handle) },
        ] as const,
      NeedsNewEpoch: () => [registration, current] as const,
      LeakRefused: () => [registration, current] as const,
    });
  });

  if (result._tag !== "Registered") {
    yield* Effect.sync(() => doc.off("update", marker));

    return yield* refuseRegistration(context, { room, row, result });
  }

  yield* Effect.annotateCurrentSpan({
    storyId,
    sigHash: row.sigHash,
    registration: result.registration,
    dropped: result.dropped,
  });
  yield* Effect.logError("Kept a story view's saved edits the owner couldn't reconcile", {
    storyId,
    sigHash: row.sigHash,
  }).pipe(Effect.when(() => result.registration === "held"));
  yield* Queue.offer(context.wake, undefined);
  yield* FiberSet.run(
    context.background,
    pinRoom(context, { room }).pipe(
      Effect.catchTag("StoryOwnerUnavailableError", () =>
        Effect.logWarning("Couldn't pin an owner story room", { storyId }),
      ),
      Effect.interruptible,
    ),
  ).pipe(Effect.unless(() => pinned));
});

export const openRoom = Effect.fn("collab.owner.openRoom")(function* (
  context: OwnedStoryContext,
  { room }: RoomOptions,
) {
  const ledger = yield* Ref.get(context.ledger);
  const pinned = Option.filter(HashMap.get(ledger.rooms, room), ({ release }) =>
    Option.isSome(release),
  );

  if (Option.isSome(pinned)) return pinned.value.doc;
  if (Option.isNone(currentRowOf(context.storyId, ledger, room))) {
    return yield* new StoryViewStaleError({ storyId: context.storyId, room });
  }

  const opened = yield* openDirect(context, room);

  yield* attachRoom(context, { room, doc: opened.doc, pinned: true }).pipe(
    Effect.tapError(() => opened.release),
  );
  yield* keepRelease(context, { room, opened });

  return opened.doc;
});

export const loadView = Effect.fn("collab.owner.loadView")(function* (
  context: OwnedStoryContext,
  options: RoomOptions,
) {
  const doc = yield* openRoom(context, options);

  return { state: Y.encodeStateAsUpdate(doc) };
});
