import type { DiscordDeliveryContext } from "#connect/discord/types";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";

interface CaptureDiscordMediaOptions {
  readonly context: DiscordDeliveryContext;
  readonly imageCount: number;
}

export const captureDiscordMedia = Effect.fn("connect.discord.captureMedia")(
  function* ({ context, imageCount }: CaptureDiscordMediaOptions) {
    const db = yield* PrismaService;
    const analytics = yield* AnalyticsService;

    if (imageCount === 0 || context.connection.createdByMemberId === null) return;

    const member = yield* db.member.findUnique({
      where: { id: context.connection.createdByMemberId },
      select: { id: true, userId: true, organizationId: true },
    });

    yield* Effect.transposeMapOption(Option.fromNullable(member), (subject) =>
      analytics
        .forSubject({ memberId: subject.id, userId: subject.userId, orgId: subject.organizationId })
        .capture("connect_message_media_mirrored", {
          $insert_id: context.delivery.id.toString(),
          target_connection_id: context.connection.id,
          peer_kind: "discord",
          operation: context.delivery.op === "update" ? "update" : "insert",
          image_count: imageCount,
        }),
    );
  },
  logAndIgnoreFailure({ label: "Could not capture Discord media analytics" }),
);
