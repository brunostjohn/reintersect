import type { StoryRoomReason } from "#collab/clientContract";
import type { CollabActor, CollabHostContext } from "#collab/host/hocuspocus";
import { describe, expect, it } from "@effect/vitest";
import {
  Connection,
  Document,
  IncomingMessage,
  MessageType,
  type WebSocketLike,
} from "@hocuspocus/server";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import {
  agentChatStoryGate,
  circleStoryGate,
  type StoryAudienceKind,
  type StoryGate,
} from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Queue, TestClock } from "effect";
import { StoryAccess } from "#collab/auth/access";
import { publishStoryAccessChange, STORY_ACCESS_CHANNEL } from "#collab/auth/publish";
import { CollabAccessWatcher } from "#collab/auth/watcher";
import {
  STORY_COLLAB_ACCESS_RECHECK_INTERVAL,
  STORY_COLLAB_WIDENED_MOVE_GRACE,
} from "#collab/config";
import { CollabConnections } from "#collab/host/connections";
import { encodeStoryRoom } from "#collab/room";

const WATCHER_LAYER = CollabAccessWatcher.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(CollabConnections.Default, StoryAccess.DefaultWithoutDependencies),
  ),
  Layer.provideMerge(Layer.mergeAll(createAllDbsLayer({ seed: true }), RedisTestLayer)),
);

const SALT = "story-watcher-salt";
const SIG_HASH = "watcher-sig";
const OPEN_READY_STATE = 1;
const COLLAB_URL = "http://localhost/collab";

interface Frame {
  readonly type: number;
  readonly text: string;
}

const readFrame = (data: Parameters<WebSocketLike["send"]>[0]) => {
  const message = new IncomingMessage(data);

  message.readVarString();

  return { type: message.readVarUint(), text: message.readVarString() };
};

const stateless = (reason: StoryRoomReason) => ({
  type: MessageType.Stateless,
  text: JSON.stringify({ type: "story.room", reason }),
});

const closing = (reason: StoryRoomReason) => ({ type: MessageType.CLOSE, text: reason });

const seedMember = Effect.gen(function* () {
  const db = yield* PrismaService;

  const memberId = createId();
  const user = yield* db.user.create({
    data: {
      id: createId(),
      name: "Story Reader",
      email: `story-reader-${memberId}@test.com`,
      emailVerified: true,
      firstName: "Story",
      lastName: "Reader",
    },
    select: { id: true },
  });

  yield* db.member.create({
    data: { id: memberId, userId: user.id, organizationId: REINTERSECT_ORG_ID, role: "member" },
  });

  return { memberId, organizationId: REINTERSECT_ORG_ID, userId: user.id } satisfies CollabActor;
});

const seedCircle = Effect.fn("test.seedCircle")(function* (memberIds: ReadonlyArray<string>) {
  const db = yield* PrismaService;

  const team = yield* db.team.create({
    data: {
      id: createId(),
      name: "Story circle",
      emoji: "🧭",
      slug: `story-circle-${createId()}`,
      orgId: REINTERSECT_ORG_ID,
      teamMembers: { create: memberIds.map((memberId) => ({ memberId, role: "member" as const })) },
    },
    select: { id: true },
  });

  return team.id;
});

interface SeedStoryOptions {
  readonly audience: {
    readonly audienceKind: StoryAudienceKind;
    readonly audienceTeamId?: string;
    readonly audienceMemberId?: string;
  };
  readonly gates: ReadonlyArray<StoryGate>;
}

const seedStory = Effect.fn("test.seedStory")(function* ({ audience, gates }: SeedStoryOptions) {
  const db = yield* PrismaService;

  const story = yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      createdByKind: "agent",
      ...audience,
      doc: {
        create: {
          secretSalt: SALT,
          lensVersion: 1,
          schemaFingerprint: "fingerprint",
          gates: { create: gates.map((gate) => ({ gate })) },
        },
      },
    },
    select: { id: true },
  });

  return story.id;
});

interface OpenConnectionOptions {
  readonly storyId: string;
  readonly actor: CollabActor;
  readonly gates: ReadonlyArray<StoryGate>;
}

const openConnection = Effect.fn("test.openConnection")(function* ({
  storyId,
  actor,
  gates,
}: OpenConnectionOptions) {
  const connections = yield* CollabConnections;

  const frames = yield* Queue.unbounded<Frame>();

  const document = yield* Effect.acquireRelease(
    Effect.sync(() => new Document(encodeStoryRoom({ storyId, sigHash: SIG_HASH, epoch: 1 }))),
    (opened) => Effect.sync(() => opened.destroy()),
  );
  const socket: WebSocketLike = {
    readyState: OPEN_READY_STATE,
    send: (data) => {
      Queue.unsafeOffer(frames, readFrame(data));
    },
    close: () => undefined,
  };
  const connection = new Connection<CollabHostContext>(
    socket,
    new Request(COLLAB_URL),
    document,
    createId(),
    { actor },
  );

  yield* connections.add({ connection, memberId: actor.memberId, gates });

  return { connection, frames, room: document.name };
});

const isOpen = ({ connection }: { readonly connection: Connection<CollabHostContext> }) =>
  connection.document.hasConnection(connection);

const settle = Effect.gen(function* () {
  const outsider = yield* seedMember;
  const owner = yield* seedMember;
  const storyId = yield* seedStory({
    audience: { audienceKind: "member", audienceMemberId: owner.memberId },
    gates: [],
  });
  const sentinel = yield* openConnection({ storyId, actor: outsider, gates: [] });

  yield* publishStoryAccessChange({ _tag: "member", memberId: outsider.memberId });

  expect(yield* Queue.take(sentinel.frames)).toStrictEqual(stateless("revoked"));
  expect(yield* Queue.take(sentinel.frames)).toStrictEqual(closing("revoked"));
});

describe("CollabAccessWatcher", () => {
  it.scoped("revokes only the member whose change cost them the story audience", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const connections = yield* CollabConnections;
      const watcher = yield* CollabAccessWatcher;

      const leaving = yield* seedMember;
      const staying = yield* seedMember;
      const teamId = yield* seedCircle([leaving.memberId, staying.memberId]);
      const storyId = yield* seedStory({
        audience: { audienceKind: "circle", audienceTeamId: teamId },
        gates: [],
      });
      const leaver = yield* openConnection({ storyId, actor: leaving, gates: [] });
      const stayer = yield* openConnection({ storyId, actor: staying, gates: [] });

      yield* watcher.subscribed;
      yield* db.teamMember.updateMany({
        where: { teamId, memberId: leaving.memberId },
        data: { disabled: true },
      });
      yield* publishStoryAccessChange({ _tag: "member", memberId: leaving.memberId });

      expect(yield* Queue.take(leaver.frames)).toStrictEqual(stateless("revoked"));
      expect(yield* Queue.take(leaver.frames)).toStrictEqual(closing("revoked"));

      yield* settle;

      const remaining = yield* connections.list(stayer.room);

      expect(isOpen(leaver)).toBe(false);
      expect(isOpen(stayer)).toBe(true);
      expect(yield* Queue.size(stayer.frames)).toBe(0);
      expect(remaining.map(({ memberId }) => memberId)).toStrictEqual([staying.memberId]);
    }).pipe(Effect.provide(WATCHER_LAYER)),
  );

  it.scoped(
    "moves a reader who gained a circle gate after the grace, in reached stories only",
    () =>
      Effect.gen(function* () {
        const watcher = yield* CollabAccessWatcher;

        const gaining = yield* seedMember;
        const outside = yield* seedMember;
        const unreached = yield* seedMember;
        const someoneElse = yield* seedMember;
        const teamId = yield* seedCircle([gaining.memberId]);
        const storyId = yield* seedStory({
          audience: { audienceKind: "workspace" },
          gates: [circleStoryGate(teamId)],
        });
        const otherStoryId = yield* seedStory({
          audience: { audienceKind: "member", audienceMemberId: someoneElse.memberId },
          gates: [],
        });
        const gainer = yield* openConnection({ storyId, actor: gaining, gates: [] });
        const bystander = yield* openConnection({ storyId, actor: outside, gates: [] });
        const elsewhere = yield* openConnection({
          storyId: otherStoryId,
          actor: unreached,
          gates: [],
        });

        yield* watcher.subscribed;
        yield* publishStoryAccessChange({ _tag: "team", teamId });

        expect(yield* Queue.take(gainer.frames)).toStrictEqual(stateless("moved"));

        yield* settle;

        expect(isOpen(gainer)).toBe(true);
        expect(yield* Queue.size(bystander.frames)).toBe(0);
        expect(yield* Queue.size(elsewhere.frames)).toBe(0);
        expect(isOpen(elsewhere)).toBe(true);

        yield* TestClock.adjust(STORY_COLLAB_WIDENED_MOVE_GRACE);

        expect(yield* Queue.take(gainer.frames)).toStrictEqual(closing("moved"));
        expect(isOpen(gainer)).toBe(false);
      }).pipe(Effect.provide(WATCHER_LAYER)),
  );

  it.scoped("moves a reader at once when an agent chat share they relied on goes away", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const watcher = yield* CollabAccessWatcher;

      const owning = yield* seedMember;
      const sharedWith = yield* seedMember;
      const conversation = yield* db.memberAgentConversation.create({
        data: { memberId: owning.memberId, organizationId: REINTERSECT_ORG_ID, title: "Chat" },
        select: { id: true },
      });
      const gate = agentChatStoryGate(conversation.id);

      yield* db.sharedMemberToMemberAgentConversation.create({
        data: {
          memberId: sharedWith.memberId,
          conversationId: conversation.id,
          permission: "read",
        },
      });

      const storyId = yield* seedStory({ audience: { audienceKind: "workspace" }, gates: [gate] });
      const owner = yield* openConnection({ storyId, actor: owning, gates: [gate] });
      const grantee = yield* openConnection({ storyId, actor: sharedWith, gates: [gate] });

      yield* watcher.subscribed;
      yield* db.sharedMemberToMemberAgentConversation.deleteMany({
        where: { memberId: sharedWith.memberId, conversationId: conversation.id },
      });
      yield* publishStoryAccessChange({
        _tag: "agentChat",
        agentConversationId: conversation.id,
      });

      expect(yield* Queue.take(grantee.frames)).toStrictEqual(stateless("moved"));
      expect(yield* Queue.take(grantee.frames)).toStrictEqual(closing("moved"));

      yield* settle;

      expect(isOpen(owner)).toBe(true);
      expect(yield* Queue.size(owner.frames)).toBe(0);
    }).pipe(Effect.provide(WATCHER_LAYER)),
  );

  it.scoped("rechecks every connection to a story when the story itself changes", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const watcher = yield* CollabAccessWatcher;

      const keeping = yield* seedMember;
      const losing = yield* seedMember;
      const storyId = yield* seedStory({ audience: { audienceKind: "workspace" }, gates: [] });
      const keeper = yield* openConnection({ storyId, actor: keeping, gates: [] });
      const loser = yield* openConnection({ storyId, actor: losing, gates: [] });

      yield* watcher.subscribed;
      yield* db.story.update({
        where: { id: storyId },
        data: { audienceKind: "member", audienceMemberId: keeping.memberId },
      });
      yield* publishStoryAccessChange({ _tag: "story", storyId });

      expect(yield* Queue.take(loser.frames)).toStrictEqual(stateless("revoked"));
      expect(yield* Queue.take(loser.frames)).toStrictEqual(closing("revoked"));

      yield* settle;

      expect(isOpen(keeper)).toBe(true);
      expect(yield* Queue.size(keeper.frames)).toBe(0);
    }).pipe(Effect.provide(WATCHER_LAYER)),
  );

  it.scoped("revokes every editor of a story once it's absorbed into another", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const watcher = yield* CollabAccessWatcher;

      const first = yield* seedMember;
      const second = yield* seedMember;
      const storyId = yield* seedStory({ audience: { audienceKind: "workspace" }, gates: [] });
      const destinationId = yield* seedStory({
        audience: { audienceKind: "workspace" },
        gates: [],
      });
      const editors = [
        yield* openConnection({ storyId, actor: first, gates: [] }),
        yield* openConnection({ storyId, actor: second, gates: [] }),
      ];

      yield* watcher.subscribed;
      yield* db.storyDoc.update({
        where: { storyId },
        data: { absorbedIntoStoryId: destinationId },
      });
      yield* publishStoryAccessChange({ _tag: "story", storyId });

      yield* Effect.forEach(
        editors,
        (editor) =>
          Effect.gen(function* () {
            expect(yield* Queue.take(editor.frames)).toStrictEqual(stateless("revoked"));
            expect(yield* Queue.take(editor.frames)).toStrictEqual(closing("revoked"));
            expect(isOpen(editor)).toBe(false);
          }),
        { discard: true },
      );
    }).pipe(Effect.provide(WATCHER_LAYER)),
  );

  it.scoped("drops malformed changes and keeps listening", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const watcher = yield* CollabAccessWatcher;

      const channel = yield* redis.subscribe(STORY_ACCESS_CHANNEL);

      yield* watcher.subscribed;
      yield* channel.publish("not json");
      yield* channel.publish(JSON.stringify({ _tag: "circle", teamId: createId() }));
      yield* settle;
    }).pipe(Effect.provide(WATCHER_LAYER)),
  );

  it.scoped("revokes a lost audience on the periodic recheck without any published change", () =>
    Effect.gen(function* () {
      const owning = yield* seedMember;
      const outsider = yield* seedMember;
      const storyId = yield* seedStory({
        audience: { audienceKind: "member", audienceMemberId: owning.memberId },
        gates: [],
      });
      const stray = yield* openConnection({ storyId, actor: outsider, gates: [] });

      yield* TestClock.adjust(STORY_COLLAB_ACCESS_RECHECK_INTERVAL);

      expect(yield* Queue.take(stray.frames)).toStrictEqual(stateless("revoked"));
      expect(yield* Queue.take(stray.frames)).toStrictEqual(closing("revoked"));
      expect(isOpen(stray)).toBe(false);
    }).pipe(Effect.provide(WATCHER_LAYER)),
  );
});
