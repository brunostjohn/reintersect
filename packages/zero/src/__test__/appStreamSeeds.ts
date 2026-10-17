import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { validParagraphContent } from "./tiptapContent";

interface SeedAppStreamOptions {
  readonly teamId: string;
  readonly name?: string;
  readonly createdAt?: Date;
  readonly revokedAt?: Date;
}

export const appStreamActorId = (appStreamId: string) => `actor-${appStreamId}`;

export const seedAppStream = Effect.fn("test.seedAppStream")(function* ({
  teamId,
  name = "Deploys",
  createdAt = new Date("2030-01-01T00:00:00.000Z"),
  revokedAt,
}: SeedAppStreamOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.appStream.create({
    data: { id, teamId, name, createdAt, revokedAt, activity: { create: {} } },
  });
  yield* db.actor.create({
    data: { id: appStreamActorId(id), kind: "app", appStreamId: id, personaKey: "", createdAt },
  });

  return id;
});

interface SeedAppConversationOptions {
  readonly teamId: string;
  readonly appStreamId: string;
  readonly lastAppActivityAt: Date;
  readonly id?: string;
}

export const seedAppConversation = Effect.fn("test.seedAppConversation")(function* ({
  teamId,
  appStreamId,
  lastAppActivityAt,
  id = createId(),
}: SeedAppConversationOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id,
      title: validParagraphContent,
      content: validParagraphContent,
      teamId,
      authorId: appStreamActorId(appStreamId),
      appStreamId,
      appThreadKey: id,
      createdAt: lastAppActivityAt,
      lastAppActivityAt,
      counts: {
        create: {
          appEventCount: 1,
          lastAppEventAt: lastAppActivityAt,
          updatedAt: lastAppActivityAt,
        },
      },
    },
  });

  return id;
});

interface SeedAppStreamSubscriptionOptions {
  readonly appStreamId: string;
  readonly teamMemberId: string;
  readonly subscribed: boolean;
  readonly lastSeenAt?: Date;
}

export const seedAppStreamSubscription = Effect.fn("test.seedAppStreamSubscription")(function* ({
  appStreamId,
  teamMemberId,
  subscribed,
  lastSeenAt,
}: SeedAppStreamSubscriptionOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.appStreamSubscription.create({
    data: { id, appStreamId, teamMemberId, subscribed, lastSeenAt },
  });

  return id;
});
