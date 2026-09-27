import type { FileTransformStatus } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import { Array, Effect, Match, Schema } from "effect";
import { knownCdnPrefixes } from "#assets/cdnPrefixes";
import { UNCAPTIONED_CUSTOM_EMOJI_WHERE } from "#jobs/customEmojiCaptionBackfill";
import {
  TRANSFORMABLE_UPLOAD_WHERE,
  unstampedEntityImageWheres,
} from "#jobs/reconcileImageTransforms";
import { makeRpc } from "#retoolRpc/make";
import { OPERATOR_NOTE_FIELDS } from "#rpcs/operatorNote";

export const GetImageTransformBacklogPayload = Schema.Struct(OPERATOR_NOTE_FIELDS);

interface UploadTransformGroup {
  readonly _count: { readonly _all: number };
  readonly transformRevision: number;
  readonly transformStatus: FileTransformStatus | null;
}

const EMPTY_UPLOAD_BACKLOG = {
  untransformed: 0,
  pending: 0,
  completedCurrent: 0,
  completedStale: 0,
  skipped: 0,
  failed: 0,
};

const uploadBucket = ({ transformRevision, transformStatus }: UploadTransformGroup) =>
  Match.value(transformStatus).pipe(
    Match.when(Match.null, () => "untransformed" as const),
    Match.when("Pending", () => "pending" as const),
    Match.when("Completed", () =>
      transformRevision >= LADDER_REVISION
        ? ("completedCurrent" as const)
        : ("completedStale" as const),
    ),
    Match.when("Skipped", () => "skipped" as const),
    Match.when("Failed", () => "failed" as const),
    Match.exhaustive,
  );

export const GetImageTransformBacklog = makeRpc({
  name: "GetImageTransformBacklog",
  payload: GetImageTransformBacklogPayload.pipe(Schema.asSchema),
  run: Effect.fn("getImageTransformBacklog")(function* ({ note }) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan({ note: note ?? "" });
    const cdnPrefixes = yield* knownCdnPrefixes;

    const wheres = unstampedEntityImageWheres(cdnPrefixes);
    const { groups, uncaptioned, unstamped } = yield* Effect.all(
      {
        groups: db.fileUpload.groupBy({
          by: ["transformStatus", "transformRevision"],
          where: TRANSFORMABLE_UPLOAD_WHERE,
          _count: { _all: true },
        }),
        unstamped: Effect.all({
          orgs: db.organization.count({ where: wheres.orgs }),
          teams: db.team.count({ where: wheres.teams }),
          users: db.user.count({ where: wheres.users }),
          customEmojis: db.customEmoji.count({ where: wheres.customEmojis }),
        }),
        uncaptioned: Effect.all({
          customEmojis: db.customEmoji.count({ where: UNCAPTIONED_CUSTOM_EMOJI_WHERE }),
        }),
      },
      { concurrency: "unbounded" },
    );

    const uploads = Array.reduce(groups, EMPTY_UPLOAD_BACKLOG, (totals, group) => {
      const bucket = uploadBucket(group);

      return { ...totals, [bucket]: totals[bucket] + group._count._all };
    });

    return { ladderRevision: LADDER_REVISION, uploads, unstamped, uncaptioned };
  }),
});
