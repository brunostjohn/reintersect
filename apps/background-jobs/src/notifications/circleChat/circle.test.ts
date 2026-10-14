import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { loadChatNotificationCircle } from "#notifications/circleChat/circle";
import { CHAT_TEAM_ID, ChatNotificationsTestLayer } from "#notifications/circleChat/testFixtures";

type OtherPeer = "reintersect" | "slack" | "forum";

const OTHER_PEERS = {
  reintersect: { kind: "reintersect", chatChannelKind: null },
  slack: { kind: "slack", chatChannelKind: "text" },
  forum: { kind: "discord", chatChannelKind: "forum" },
} as const;

const connectCircle = Effect.fn("test.connectCircle")(function* (other: OtherPeer) {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      status: "active",
      peers: {
        create: [
          {
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId: CHAT_TEAM_ID,
            displayName: "All hands",
          },
          { ...OTHER_PEERS[other], role: "peer", status: "active", displayName: "Other" },
        ],
      },
    },
  });
});

describe("loadChatNotificationCircle", () => {
  it.effect.each<OtherPeer>(["slack", "reintersect"])(
    "treats a circle whose other peer is %s as a chat circle",
    (other) =>
      Effect.gen(function* () {
        yield* connectCircle(other);

        const circle = yield* loadChatNotificationCircle(CHAT_TEAM_ID);

        expect(Option.map(circle, ({ teamId }) => teamId)).toEqual(Option.some(CHAT_TEAM_ID));
      }).pipe(Effect.provide(ChatNotificationsTestLayer)),
  );

  it.effect("keeps the legacy notifications for a circle connected to a Discord forum", () =>
    Effect.gen(function* () {
      yield* connectCircle("forum");

      expect(yield* loadChatNotificationCircle(CHAT_TEAM_ID)).toEqual(Option.none());
    }).pipe(Effect.provide(ChatNotificationsTestLayer)),
  );
});
