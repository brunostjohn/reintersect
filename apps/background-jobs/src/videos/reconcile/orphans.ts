import { PrismaService } from "@reintersect/database";
import { Duration, Effect } from "effect";

const ORPHAN_MIN_AGE = Duration.minutes(5);

const ORPHAN_MAX_AGE = Duration.days(7);

export interface FindOrphanAgentVideosOptions {
  readonly bucket: string;
  readonly nowMs: number;
  readonly take: number;
}

export const findOrphanAgentVideos = Effect.fn("videos.reconcile.findOrphanAgentVideos")(
  function* ({ bucket, nowMs, take }: FindOrphanAgentVideosOptions) {
    const db = yield* PrismaService;

    return yield* db.fileUpload.findMany({
      where: {
        status: "Uploaded",
        mimeType: { startsWith: "video/" },
        bucket,
        videoAsset: { is: null },
        agentConversationAttachment: { isNot: null },
        createdAt: {
          gte: new Date(nowMs - Duration.toMillis(ORPHAN_MAX_AGE)),
          lt: new Date(nowMs - Duration.toMillis(ORPHAN_MIN_AGE)),
        },
      },
      select: { id: true },
      orderBy: { createdAt: "asc" },
      take,
    });
  },
);
