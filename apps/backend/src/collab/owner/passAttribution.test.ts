import type { OwnerStory } from "./state";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { paragraph, text } from "@reintersect/story-doc/testing";
import { Effect, HashMap, Layer, Option, Ref } from "effect";
import { FlushBlockOrigin } from "#collab/types";
import { recordStoryEditors } from "./editLoop";
import { passContext } from "./lifecycleFixtures";
import { runOwnerPass } from "./passLoop";
import { StoryRoomHost } from "./roomHost";
import {
  agentWrite,
  CORE,
  clientEdit,
  docOf,
  insertAfter,
  P3,
  PUBLIC,
  registered,
  roomOf,
  SECTION_ANCHOR,
  storyOf,
} from "./testFixtures";

const UNUSED_SERVICES = Layer.mergeAll(
  Layer.succeed(PrismaService, {} as never),
  Layer.succeed(RedisClientService, {} as never),
  Layer.succeed(StoryRoomHost, {} as never),
);

const typedStory = () =>
  clientEdit({
    story: registered(storyOf(CORE), PUBLIC),
    signature: PUBLIC,
    node: docOf(paragraph("p1", text("Public plan, typed")), SECTION_ANCHOR, P3),
  });

const withWrite = (story: OwnerStory, requestedByMemberId: string | null) => {
  const write = agentWrite(
    "w1",
    insertAfter({ after: "p3", block: paragraph("p9", text("Agent note")), gate: null }),
  );

  return {
    ...story,
    writes: [
      {
        ...write,
        request: { ...write.request, origin: { ...write.request.origin, requestedByMemberId } },
      },
    ],
  };
};

describe("owner pass attribution", () => {
  it.scoped("sets a person's edit time at the pass even before anyone is known to have typed", () =>
    Effect.gen(function* () {
      const context = yield* passContext(typedStory(), []);

      yield* runOwnerPass(context);

      const ledger = yield* Ref.get(context.ledger);
      const session = HashMap.get(ledger.sessions, "p1");

      expect(ledger.buffer.blockOrigins).toEqual([
        FlushBlockOrigin.PersonUpdated({ blockId: "p1", at: 0 }),
      ]);
      expect(
        Option.map(HashMap.get(ledger.origins, "p1"), ({ lastHumanEditAt }) => lastHumanEditAt),
      ).toEqual(Option.some(0));
      expect(Option.map(session, ({ sigHash, rooms }) => ({ sigHash, rooms }))).toEqual(
        Option.some({ sigHash: PUBLIC.sigHash, rooms: [roomOf(PUBLIC)] }),
      );
      expect(Option.flatMap(session, ({ editors }) => editors)).toEqual(Option.none());
    }).pipe(Effect.provide(UNUSED_SERVICES)),
  );

  it.scoped("attaches the members who touched the block to the session the pass opens", () =>
    Effect.gen(function* () {
      const context = yield* passContext(typedStory(), []);

      yield* recordStoryEditors(context, {
        storyId: "story1",
        room: roomOf(PUBLIC),
        memberId: "alice",
        blockIds: ["p1"],
        at: 0,
      });
      yield* runOwnerPass(context);

      const ledger = yield* Ref.get(context.ledger);

      expect(ledger.buffer.blockOrigins).toEqual([
        FlushBlockOrigin.PersonUpdated({ blockId: "p1", at: 0 }),
        FlushBlockOrigin.Editors({ blockId: "p1", memberIds: ["alice"], createdByMemberId: null }),
      ]);
      expect(ledger.buffer.memberIds).toEqual(["alice"]);
    }).pipe(Effect.provide(UNUSED_SERVICES)),
  );

  it.scoped("records the writer's own block so it can revise it, and never as a person's", () =>
    Effect.gen(function* () {
      const context = yield* passContext(withWrite(registered(storyOf(CORE), PUBLIC), null), []);

      yield* runOwnerPass(context);

      const ledger = yield* Ref.get(context.ledger);

      expect(ledger.buffer.blockOrigins).toEqual([
        FlushBlockOrigin.AgentCreated({
          blockId: "p9",
          writeId: "w1",
          requestedByMemberId: null,
          at: 0,
        }),
      ]);
      expect(HashMap.get(ledger.origins, "p9")).toEqual(
        Option.some({
          owner: "writer",
          humanAuthored: false,
          lastHumanEditAt: null,
          lastAgentWriteId: "w1",
        }),
      );
      expect(HashMap.isEmpty(ledger.sessions)).toBe(true);
    }).pipe(Effect.provide(UNUSED_SERVICES)),
  );

  it.scoped("counts a requested block as the requester's edit while the writer keeps it", () =>
    Effect.gen(function* () {
      const context = yield* passContext(withWrite(registered(storyOf(CORE), PUBLIC), "alice"), []);

      yield* runOwnerPass(context);

      const ledger = yield* Ref.get(context.ledger);

      expect(ledger.buffer.blockOrigins).toEqual([
        FlushBlockOrigin.AgentCreated({
          blockId: "p9",
          writeId: "w1",
          requestedByMemberId: "alice",
          at: 0,
        }),
      ]);
      expect(HashMap.get(ledger.origins, "p9")).toEqual(
        Option.some({
          owner: "requested",
          humanAuthored: false,
          lastHumanEditAt: 0,
          lastAgentWriteId: "w1",
        }),
      );
    }).pipe(Effect.provide(UNUSED_SERVICES)),
  );
});
