import type { EmulatedSlackEvent } from "@reintersect/effect/test/slackEmulator";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  deletedSlackTs,
  editedSlackTs,
  postedSlackText,
  SLACK_EMULATOR_CONNECT_APP,
  SlackEmulator,
  sharedSlackFile,
  slackReaction,
} from "@reintersect/effect/test/slackEmulator";
import { Array, Effect, Exit, Option } from "effect";
import { handleSlackEvent } from "#connect/slackEvents";
import { connectLaunchChannel, deliveriesForEvent, EmulatedConnectLayer } from "./fixtures";

const connectWithEvents = Effect.gen(function* () {
  const emulator = yield* SlackEmulator;

  yield* emulator.handleEvents(handleSlackEvent);

  return yield* connectLaunchChannel;
});

const storedEvent = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectSlackEvent.findUniqueOrThrow({ where: { id }, select: { payload: true } }),
  );

const eventId = ({ payload }: EmulatedSlackEvent) => String(payload.event_id);

describe("Slack events from the emulator into the events handler", () => {
  it.live("queues a delivery to the host circle for a person's message", () =>
    Effect.gen(function* () {
      const emulator = yield* SlackEmulator;

      const { peer, hostPeerId } = yield* connectWithEvents;
      const channel = emulator.channels.launch;
      const ts = yield* emulator.post({ as: "ada", channel, text: "Can we ship on Thursday?" });
      const event = yield* emulator.lastEvent(postedSlackText("Can we ship on Thursday?"));

      expect(event).toMatchObject({ signatureVerified: true, appIdAdded: true });
      expect(Option.map(event.outcome, Exit.isSuccess)).toStrictEqual(Option.some(true));
      expect(yield* deliveriesForEvent(eventId(event))).toStrictEqual([
        {
          sourcePeerId: peer.id,
          targetPeerId: hostPeerId,
          op: "insert",
          objectKind: "post",
          sourceRowId: ts,
          sourceRootId: ts,
        },
      ]);
      expect((yield* storedEvent(eventId(event))).payload).toMatchObject({
        api_app_id: SLACK_EMULATOR_CONNECT_APP.appId,
        event: { type: "message", ts, user: emulator.people.ada.id },
      });
    }).pipe(Effect.provide(EmulatedConnectLayer)),
  );

  it.live("ignores the bot's own connect notice and every other channel", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* SlackEmulator;

      yield* connectWithEvents;
      yield* emulator.post({ as: "grace", channel: emulator.channels.secret, text: "Not shared" });

      const events = yield* emulator.events;
      const deliveries = yield* db.connectDelivery.findMany({
        where: { externalEventId: { not: null } },
      });

      expect(Array.isNonEmptyReadonlyArray(events)).toBe(true);
      expect(Array.every(events, ({ signatureVerified }) => signatureVerified)).toBe(true);
      expect(Array.every(events, ({ outcome }) => Option.exists(outcome, Exit.isSuccess))).toBe(
        true,
      );
      expect(deliveries).toEqual([]);
    }).pipe(Effect.provide(EmulatedConnectLayer)),
  );

  it.live("threads a reply, an edit, a reaction and a delete onto the conversation", () =>
    Effect.gen(function* () {
      const emulator = yield* SlackEmulator;

      const { peer, hostPeerId } = yield* connectWithEvents;
      const channel = emulator.channels.launch;
      const anchor = yield* emulator.post({ as: "ada", channel, text: "Pricing page copy" });
      const reply = yield* emulator.post({
        as: "grace",
        channel,
        text: "Looks good",
        threadTs: anchor,
      });

      yield* emulator.edit({ as: "ada", channel, ts: anchor, text: "Pricing page copy, final" });
      yield* emulator.react({ as: "grace", channel, ts: anchor, name: "tada" });
      yield* emulator.remove({ as: "grace", channel, ts: reply });

      const route = { sourcePeerId: peer.id, targetPeerId: hostPeerId };
      const replied = yield* emulator.lastEvent(postedSlackText("Looks good"));
      const edited = yield* emulator.lastEvent(editedSlackTs(anchor));
      const reaction = yield* emulator.lastEvent(slackReaction("reaction_added", "tada"));
      const deleted = yield* emulator.lastEvent(deletedSlackTs(reply));

      expect(yield* deliveriesForEvent(eventId(replied))).toStrictEqual([
        { ...route, op: "insert", objectKind: "reply", sourceRowId: reply, sourceRootId: anchor },
      ]);
      expect(yield* deliveriesForEvent(eventId(edited))).toStrictEqual([
        { ...route, op: "update", objectKind: "post", sourceRowId: anchor, sourceRootId: anchor },
      ]);
      expect(yield* deliveriesForEvent(eventId(reaction))).toStrictEqual([
        { ...route, op: "update", objectKind: "post", sourceRowId: anchor, sourceRootId: anchor },
      ]);
      expect(yield* deliveriesForEvent(eventId(deleted))).toStrictEqual([
        { ...route, op: "delete", objectKind: "reply", sourceRowId: reply, sourceRootId: anchor },
      ]);
    }).pipe(Effect.provide(EmulatedConnectLayer)),
  );

  it.live("queues a shared file as a new conversation", () =>
    Effect.gen(function* () {
      const emulator = yield* SlackEmulator;

      const { peer, hostPeerId } = yield* connectWithEvents;
      const upload = yield* emulator.upload({
        as: "ada",
        channel: emulator.channels.launch,
        name: "pricing.png",
        bytes: new Uint8Array([137, 80, 78, 71]),
      });
      const event = yield* emulator.lastEvent(sharedSlackFile(upload.fileId));

      expect(yield* deliveriesForEvent(eventId(event))).toStrictEqual([
        {
          sourcePeerId: peer.id,
          targetPeerId: hostPeerId,
          op: "insert",
          objectKind: "post",
          sourceRowId: upload.ts,
          sourceRootId: upload.ts,
        },
      ]);
    }).pipe(Effect.provide(EmulatedConnectLayer)),
  );

  it.live("stores a redelivered event once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* SlackEmulator;

      yield* connectWithEvents;
      yield* emulator.post({ as: "ada", channel: emulator.channels.launch, text: "Once" });

      const event = yield* emulator.lastEvent(postedSlackText("Once"));
      const replayed = yield* handleSlackEvent(yield* emulator.redeliver(event));

      expect(replayed).toStrictEqual({ status: "duplicate" });
      expect(yield* db.connectDelivery.count({ where: { externalEventId: eventId(event) } })).toBe(
        1,
      );
    }).pipe(Effect.provide(EmulatedConnectLayer)),
  );
});
