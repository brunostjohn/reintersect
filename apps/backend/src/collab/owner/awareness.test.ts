import type { Signature, StoryAgentOp } from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import type { CaretJson } from "./awarenessCursor";
import type { OwnerView } from "./state";
import type { OwnedStoryContext } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Document } from "@hocuspocus/server";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { paragraph, text } from "@reintersect/story-doc/testing";
import {
  Array,
  Duration,
  Effect,
  Fiber,
  HashMap,
  Layer,
  Option,
  Queue,
  Ref,
  TestClock,
} from "effect";
import { applyAwarenessUpdate } from "y-protocols/awareness";
import { STORY_COLLAB_AWARENESS_REFRESH_INTERVAL } from "#collab/config";
import { mirrorAwareness, STORY_AWARENESS_MIRROR_DEBOUNCE } from "./awareness";
import { agentClientId, encodeAwarenessEntries, mirrorClientId } from "./awarenessCodec";
import { readCaret, roomPositions, streamEnd, writeCaret } from "./awarenessCursor";
import { STORY_AGENT_CARET_COLOR, STORY_AGENT_CARET_STALE_AFTER } from "./awarenessMap";
import { awarenessRelayChannel } from "./awarenessRelay";
import { passContext } from "./lifecycleFixtures";
import { runOwnerPass } from "./passLoop";
import { StoryRoomHost } from "./roomHost";
import {
  agentWrite,
  CLIENT_ORIGIN,
  CORE,
  PUBLIC,
  roomOf,
  storyOf,
  TEAM_VIEW,
  viewOf,
} from "./testFixtures";
import { registerView } from "./views";

const UNUSED_SERVICES = Layer.mergeAll(
  Layer.succeed(PrismaService, {} as never),
  Layer.succeed(StoryRoomHost, {} as never),
);

const DEBOUNCE_MILLIS = Duration.toMillis(STORY_AWARENESS_MIRROR_DEBOUNCE);

const REFRESH_MILLIS = Duration.toMillis(STORY_COLLAB_AWARENESS_REFRESH_INTERVAL);

const MIRROR_AWAITING_SIGNAL = -1;

const STREAM_TEXT: StoryAgentOp = {
  _tag: "streamText",
  streamId: "st1",
  after: { blockId: "p1" },
  seq: 1,
  text: "Drafting",
  done: false,
};

const LAST_FRAME: StoryAgentOp = { ...STREAM_TEXT, seq: 2, text: "Drafting done", done: true };

const STALE_MILLIS = Duration.toMillis(STORY_AGENT_CARET_STALE_AFTER);

const STREAM_ENDINGS: ReadonlyArray<StoryAgentOp> = [
  { _tag: "commitStream", streamId: "st1", blocks: [paragraph("p9", text("Drafted"))] },
  { _tag: "cancelStream", streamId: "st1" },
];

interface AttachViewOptions {
  readonly signature: Signature;
  readonly doc: Document;
}

interface QueueWriteOptions {
  readonly writeId: string;
  readonly op: StoryAgentOp;
}

interface ClientStateOptions {
  readonly clientId: number;
  readonly clock: number;
  readonly state: unknown;
}

const settle = (millis: number) =>
  TestClock.adjust(Duration.millis(millis)).pipe(Effect.zipRight(Effect.yieldNow()));

const member = (memberId: string, cursor: CaretJson | null) => ({
  user: { kind: "member", memberId, name: memberId, avatarUrl: null, color: "#3b82f6" },
  cursor,
});

const positionsOf = (view: OwnerView) =>
  Option.getOrThrow(roomPositions(view.ydoc, view.projection.doc));

const textStart = (view: OwnerView, blockId: string) =>
  Option.getOrThrow(
    Array.findFirst(
      Array.range(0, view.projection.doc.content.size),
      (pos) => view.projection.doc.nodeAt(pos)?.attrs.blockId === blockId,
    ),
  ) + 1;

const caretIn = (view: OwnerView, pos: number) =>
  Option.getOrThrow(writeCaret(positionsOf(view), { anchor: pos, head: pos }));

const setClientState = (doc: Document, { clientId, clock, state }: ClientStateOptions) =>
  Effect.sync(() =>
    applyAwarenessUpdate(
      doc.awareness,
      encodeAwarenessEntries([{ clientId, clock, json: JSON.stringify(state) }]),
      CLIENT_ORIGIN,
    ),
  );

const scopedDocument = (signature: Signature) =>
  Effect.acquireRelease(
    Effect.sync(() => new Document(roomOf(signature))),
    (doc) => Effect.sync(() => doc.destroy()),
  );

const attachView = (context: OwnedStoryContext, { signature, doc }: AttachViewOptions) =>
  Ref.update(context.ledger, (ledger) => {
    const room = roomOf(signature);
    const result = registerView({
      story: ledger.story,
      room,
      epoch: 1,
      signature,
      ydoc: doc,
      persisted: Option.none(),
    });

    if (result._tag !== "Registered") throw new Error(`Expected a registered view: ${result._tag}`);

    return {
      ...ledger,
      story: result.story,
      rooms: HashMap.set(ledger.rooms, room, {
        room,
        sigHash: signature.sigHash,
        doc,
        marker: () => undefined,
        release: Option.none(),
        absentSince: Option.none(),
      }),
    };
  });

const queueWrite = (context: OwnedStoryContext, { writeId, op }: QueueWriteOptions) =>
  Ref.update(context.ledger, (ledger) => ({
    ...ledger,
    story: { ...ledger.story, writes: [...ledger.story.writes, agentWrite(writeId, op)] },
  }));

const viewsIn = (context: OwnedStoryContext) =>
  Effect.map(Ref.get(context.ledger), ({ story }) => ({
    team: viewOf(story, TEAM_VIEW),
    open: viewOf(story, PUBLIC),
  }));

const mirroredStory = (core: Node) =>
  Effect.gen(function* () {
    const context = yield* passContext(storyOf(core), []);
    const open = yield* scopedDocument(PUBLIC);
    const team = yield* scopedDocument(TEAM_VIEW);

    yield* attachView(context, { signature: PUBLIC, doc: open });
    yield* attachView(context, { signature: TEAM_VIEW, doc: team });

    const signals = yield* Queue.dropping<void>(1);
    const fiber = yield* Effect.forkScoped(mirrorAwareness(context, signals));

    yield* settle(0);

    const mirror = Queue.offer(signals, undefined).pipe(Effect.zipRight(settle(DEBOUNCE_MILLIS)));

    return { context, signals, fiber, open, team, mirror };
  });

const withRelays = <A, E, R>(
  body: (channels: Ref.Ref<ReadonlyArray<string>>) => Effect.Effect<A, E, R>,
) =>
  Effect.flatMap(Ref.make<ReadonlyArray<string>>([]), (channels) =>
    Effect.provideService(
      body(channels),
      RedisClientService,
      RedisClientService.make({
        subscribeBuffer: (channel: string) =>
          Effect.succeed({
            publish: () => Ref.update(channels, Array.append(channel)).pipe(Effect.as(1)),
          }),
      } as never),
    ),
  );

describe("awareness mirror", () => {
  it.scoped(
    "mirrors a member's caret into the other view, refreshes it and clears it on leave",
    () =>
      withRelays((channels) =>
        Effect.gen(function* () {
          const { context, signals, open, team, mirror } = yield* mirroredStory(CORE);
          const views = yield* viewsIn(context);
          const id = mirrorClientId({
            sourceRoom: roomOf(TEAM_VIEW),
            sourceClientId: 7,
            targetRoom: roomOf(PUBLIC),
          });
          const at = textStart(views.open, "p3") + 2;

          yield* setClientState(team, {
            clientId: 7,
            clock: 1,
            state: member("member-ada", caretIn(views.team, textStart(views.team, "p3") + 2)),
          });
          yield* mirror;

          const mirrored = open.awareness.getStates().get(id);
          const firstClock = open.awareness.meta.get(id)?.clock ?? 0;

          expect(mirrored?.user).toEqual(member("member-ada", null).user);
          expect(readCaret(positionsOf(views.open), mirrored?.cursor)).toEqual(
            Option.some({ anchor: at, head: at }),
          );
          expect(yield* Ref.get(channels)).toContain(awarenessRelayChannel(roomOf(PUBLIC)));
          expect(Array.fromIterable(team.awareness.getStates().keys())).toEqual([7]);
          expect(yield* Queue.size(signals)).toBe(MIRROR_AWAITING_SIGNAL);

          yield* settle(REFRESH_MILLIS);
          yield* settle(DEBOUNCE_MILLIS);

          expect(open.awareness.meta.get(id)?.clock ?? 0).toBeGreaterThan(firstClock);
          expect(open.awareness.getStates().get(id)).toEqual(mirrored);

          yield* setClientState(team, { clientId: 7, clock: 2, state: null });
          yield* settle(DEBOUNCE_MILLIS);

          expect(open.awareness.getStates().has(id)).toBe(false);
        }),
      ).pipe(Effect.provide(UNUSED_SERVICES)),
  );

  it.scoped.each(STREAM_ENDINGS)(
    "shows the agent caret while a stream writes and clears it on $_tag",
    (ending) =>
      withRelays(() =>
        Effect.gen(function* () {
          const { context, open, team, mirror } = yield* mirroredStory(CORE);
          const openId = agentClientId({ streamId: "st1", targetRoom: roomOf(PUBLIC) });
          const teamId = agentClientId({ streamId: "st1", targetRoom: roomOf(TEAM_VIEW) });

          yield* queueWrite(context, { writeId: "w-stream", op: STREAM_TEXT });
          yield* runOwnerPass(context);
          yield* mirror;

          const views = yield* viewsIn(context);
          const caret = open.awareness.getStates().get(openId);
          const end = Option.getOrThrow(streamEnd(views.open.projection.doc, "st1"));

          expect(caret?.user).toEqual({
            kind: "agent",
            writing: true,
            color: STORY_AGENT_CARET_COLOR,
          });
          expect(readCaret(positionsOf(views.open), caret?.cursor)).toEqual(
            Option.some({ anchor: end, head: end }),
          );
          expect(team.awareness.getStates().get(teamId)?.user.kind).toBe("agent");

          yield* queueWrite(context, { writeId: "w-last", op: LAST_FRAME });
          yield* runOwnerPass(context);
          yield* mirror;

          expect(open.awareness.getStates().get(openId)?.user.kind).toBe("agent");
          expect(team.awareness.getStates().get(teamId)?.user.kind).toBe("agent");

          yield* queueWrite(context, { writeId: "w-end", op: ending });
          yield* runOwnerPass(context);
          yield* mirror;

          expect(open.awareness.getStates().has(openId)).toBe(false);
          expect(team.awareness.getStates().has(teamId)).toBe(false);
        }),
      ).pipe(Effect.provide(UNUSED_SERVICES)),
  );

  it.scoped("clears the agent caret of a stream that has had no frame for 30 seconds", () =>
    withRelays(() =>
      Effect.gen(function* () {
        const { context, open, mirror } = yield* mirroredStory(CORE);
        const openId = agentClientId({ streamId: "st1", targetRoom: roomOf(PUBLIC) });

        yield* queueWrite(context, { writeId: "w-stream", op: STREAM_TEXT });
        yield* runOwnerPass(context);
        yield* mirror;
        yield* settle(STALE_MILLIS - DEBOUNCE_MILLIS * 3);
        yield* mirror;

        expect(open.awareness.getStates().get(openId)?.user.kind).toBe("agent");

        yield* settle(DEBOUNCE_MILLIS);
        yield* mirror;

        expect(open.awareness.getStates().has(openId)).toBe(false);
        expect((yield* Ref.get(context.ledger)).story.streams.get("st1")?.phase).toBe("open");
      }),
    ).pipe(Effect.provide(UNUSED_SERVICES)),
  );

  it.scoped("clears what it mirrored from and into a room that detaches", () =>
    withRelays(() =>
      Effect.gen(function* () {
        const { context, open, team, mirror } = yield* mirroredStory(CORE);
        const intoOpen = mirrorClientId({
          sourceRoom: roomOf(TEAM_VIEW),
          sourceClientId: 7,
          targetRoom: roomOf(PUBLIC),
        });
        const intoTeam = mirrorClientId({
          sourceRoom: roomOf(PUBLIC),
          sourceClientId: 8,
          targetRoom: roomOf(TEAM_VIEW),
        });

        yield* setClientState(team, { clientId: 7, clock: 1, state: member("member-ada", null) });
        yield* setClientState(open, { clientId: 8, clock: 1, state: member("member-bob", null) });
        yield* mirror;

        expect(open.awareness.getStates().has(intoOpen)).toBe(true);
        expect(team.awareness.getStates().has(intoTeam)).toBe(true);

        yield* Ref.update(context.ledger, (ledger) => ({
          ...ledger,
          rooms: HashMap.remove(ledger.rooms, roomOf(TEAM_VIEW)),
        }));
        yield* mirror;

        expect(open.awareness.getStates().has(intoOpen)).toBe(false);
        expect(team.awareness.getStates().has(intoTeam)).toBe(false);
      }),
    ).pipe(Effect.provide(UNUSED_SERVICES)),
  );

  it.scoped("clears every mirrored caret when the mirror stops", () =>
    withRelays(() =>
      Effect.gen(function* () {
        const { fiber, open, team, mirror } = yield* mirroredStory(CORE);
        const intoOpen = mirrorClientId({
          sourceRoom: roomOf(TEAM_VIEW),
          sourceClientId: 7,
          targetRoom: roomOf(PUBLIC),
        });

        yield* setClientState(team, { clientId: 7, clock: 1, state: member("member-ada", null) });
        yield* mirror;

        expect(open.awareness.getStates().has(intoOpen)).toBe(true);

        yield* Fiber.interrupt(fiber);

        expect(open.awareness.getStates().has(intoOpen)).toBe(false);
        expect(team.awareness.getStates().has(7)).toBe(true);
      }),
    ).pipe(Effect.provide(UNUSED_SERVICES)),
  );
});
