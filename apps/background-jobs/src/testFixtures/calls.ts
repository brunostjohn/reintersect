import type { RedisClientService, S3Service, WebPush } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsTestLayer,
  RedisTestLayer,
  S3TestLayer,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { type Effect, Layer } from "effect";

export const CALL_ID = "call-1";
export const CALL_POST_ID = "post-1";
export const CALL_TEAM_ID = "team-1";
export const CALL_CREATOR_ID = "member-creator";

export const callTitleDocument = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

export const callRecord = (overrides: Record<string, unknown> = {}) => ({
  id: CALL_ID,
  organizationId: "org-1",
  teamId: CALL_TEAM_ID,
  postId: CALL_POST_ID,
  createdById: CALL_CREATOR_ID,
  status: "live",
  scheduledFor: null,
  durationMinutes: null,
  timeZone: null,
  note: null,
  summary: null,
  scheduleSequence: 0,
  shareToken: "share-token",
  post: { id: CALL_POST_ID, title: callTitleDocument("Pricing page"), aiGeneratedTitle: null },
  team: { id: CALL_TEAM_ID, name: "Product", emoji: "🚀", slug: "product" },
  createdBy: {
    id: CALL_CREATOR_ID,
    deactivated: false,
    timeZone: "America/Los_Angeles",
    user: { firstName: "Ada", image: null },
  },
  participants: [],
  invites: [],
  ...overrides,
});

interface CallNotificationContext {
  actorId?: string;
}

export interface RunnableCallNotification<Payload> {
  membersToNotify: (
    payload: Payload,
    context: CallNotificationContext,
  ) => Effect.Effect<string[], unknown, PrismaService>;
  run: (
    payload: Payload,
    context: CallNotificationContext,
  ) => Effect.Effect<void, unknown, PrismaService | RedisClientService | S3Service | WebPush>;
}

export const callNotificationTestLayer = (prisma: object) =>
  Layer.mergeAll(
    AnalyticsTestLayer,
    Layer.succeed(PrismaService, prisma as never),
    RedisTestLayer,
    S3TestLayer,
    WebPushTestLayer,
  );
