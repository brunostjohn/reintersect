import { PrismaService } from "@reintersect/database";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Effect, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { SearchSyncScheduler } from "#services/searchSync";
import {
  CONVERTIBLE_LOCATIONS,
  type LocatedUpload,
  loadLocatedDocument,
  saveLocatedDocument,
} from "#videos/fileNodeDocuments";
import { rewriteVideoFileNodes } from "#videos/fileNodeRewrite";
import { legacyVideoUploadsWhere } from "#videos/legacyVideoUploads";
import { VideoScheduling } from "#videos/scheduling";

const UPLOAD_PAGE_SIZE = 200;

export const LocatedUploadSchema = Schema.Struct({
  id: Schema.String,
  fileName: Schema.String,
  fileSize: Schema.Number,
  mimeType: Schema.String,
  location: Schema.Literal(...CONVERTIBLE_LOCATIONS),
  locationId: Schema.String,
});

interface ConvertUploadOptions {
  readonly dryRun: boolean;
  readonly upload: LocatedUpload;
}

export const rewriteVideoUploadDocument = Effect.fn("jobs.backfillVideoFileNodes.rewrite")(
  function* ({ dryRun, upload }: ConvertUploadOptions) {
    const loaded = yield* loadLocatedDocument(upload);
    const candidate = Option.flatMap(loaded, (located) =>
      Option.map(rewriteVideoFileNodes({ document: located.content, upload }), (content) => ({
        ...located,
        content,
      })),
    );

    if (Option.isNone(candidate)) return Option.none<Option.Option<string>>();

    const document = candidate.value;
    const valid = yield* validateTiptapDocument({
      type: document.contentType,
      document: document.content,
    }).pipe(
      Effect.as(true),
      Effect.catchTag("ParseError", () =>
        Effect.logWarning("Skipped a video file node rewrite that failed validation", {
          fileUploadId: upload.id,
          location: upload.location,
          locationId: upload.locationId,
        }).pipe(Effect.as(false)),
      ),
    );

    if (!valid) return Option.none<Option.Option<string>>();

    yield* saveLocatedDocument({ document, upload }).pipe(Effect.unless(() => dryRun));

    return Option.some(document.postId);
  },
);

const logScheduleFailure = (fileUploadId: string) => (cause: unknown) =>
  Effect.logWarning("Failed to schedule the follow-up of a video file node rewrite", {
    cause,
    fileUploadId,
  });

const convertUpload = Effect.fn("jobs.backfillVideoFileNodes.upload")(function* ({
  dryRun,
  upload,
}: ConvertUploadOptions) {
  const db = yield* PrismaService;
  const videos = yield* VideoScheduling;
  const search = yield* SearchSyncScheduler;

  const converted = yield* db.$transaction(rewriteVideoUploadDocument({ dryRun, upload }));

  if (Option.isNone(converted) || dryRun) return Option.isSome(converted);

  yield* videos.scheduleIngest(upload.id).pipe(
    Effect.catchTags({
      AddJobError: logScheduleFailure(upload.id),
      GetQueueError: logScheduleFailure(upload.id),
    }),
  );
  yield* Effect.forEach(Option.toArray(converted.value), search.schedulePostSync, {
    discard: true,
  }).pipe(
    Effect.catchTags({
      AddJobError: logScheduleFailure(upload.id),
      GetQueueError: logScheduleFailure(upload.id),
    }),
  );

  return true;
});

export const BackfillVideoFileNodes = createJob({
  id: "backfill-video-file-nodes",
  payload: Schema.Struct({
    organizationId: Schema.optional(Schema.String),
    dryRun: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  }),
  concurrency: 1,
  run: Effect.fn("jobs.backfillVideoFileNodes")(function* ({ organizationId, dryRun }) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan({ organizationId, dryRun });

    const walked = yield* Effect.iterate(
      { cursor: Option.none<string>(), done: false, scanned: 0, rewritten: 0 },
      {
        while: ({ done }) => !done,
        body: (state) =>
          Effect.gen(function* () {
            const page = yield* db.fileUpload.findMany({
              where: {
                ...legacyVideoUploadsWhere(organizationId),
                id: Option.match(state.cursor, {
                  onNone: () => undefined,
                  onSome: (gt) => ({ gt }),
                }),
              },
              select: {
                id: true,
                fileName: true,
                fileSize: true,
                mimeType: true,
                uploadLocation: true,
                locationId: true,
              },
              orderBy: { id: "asc" },
              take: UPLOAD_PAGE_SIZE,
            });
            const uploads = Array.filterMap(page, ({ uploadLocation, ...upload }) =>
              Schema.decodeUnknownOption(LocatedUploadSchema)({
                ...upload,
                location: uploadLocation,
              }),
            );
            const converted = yield* Effect.forEach(uploads, (upload) =>
              convertUpload({ dryRun, upload }),
            );

            return {
              cursor: Array.last(page).pipe(
                Option.map(({ id }) => id),
                Option.orElse(() => state.cursor),
              ),
              done: page.length < UPLOAD_PAGE_SIZE,
              scanned: state.scanned + page.length,
              rewritten: state.rewritten + Array.filter(converted, Boolean).length,
            };
          }),
      },
    );
    const counts = {
      scanned: walked.scanned,
      rewritten: walked.rewritten,
      skipped: walked.scanned - walked.rewritten,
    };

    yield* Effect.annotateCurrentSpan(counts);
    yield* Effect.logInfo("Backfilled the video file nodes", { ...counts, dryRun, organizationId });
  }),
});
