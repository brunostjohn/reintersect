import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { getUploadAssetIds } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { PUBLISHED_DM } from "#lib/publishedMessages";
import { unlinkedDmUploadsWhere } from "./dmUploadLinksDiscovery";
import { workspaceFilter } from "./mediaDiscovery";

const DM_UPLOAD_LINK_BATCH_SIZE = 500;

interface UploadLink {
  readonly messageId: string;
  readonly uploadId: string;
}

const linkUploads = Effect.fn("backfills.dmUploadLinks.link")(function* (
  links: ReadonlyArray<UploadLink>,
) {
  const db = yield* PrismaService;

  return yield* db.$executeRaw(Prisma.sql`
    UPDATE "fileUploads" upload
    SET "memberChatMessageId" = link."messageId", "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM unnest(
      ${Array.map(links, ({ messageId }) => messageId)}::text[],
      ${Array.map(links, ({ uploadId }) => uploadId)}::text[]
    ) AS link("messageId", "uploadId")
    WHERE upload."id" = link."uploadId"
      AND upload."uploadLocation" = 'Message'
      AND upload."locationId" = link."messageId"
      AND upload."memberChatMessageId" IS NULL
  `);
});

interface LinkBatchOptions {
  readonly memberId: string;
  readonly cutoff: Date;
  readonly after: Option.Option<string>;
}

const linkBatch = Effect.fn("backfills.dmUploadLinks.linkBatch")(function* ({
  memberId,
  cutoff,
  after,
}: LinkBatchOptions) {
  const db = yield* PrismaService;

  const uploads = yield* db.fileUpload.findMany({
    where: {
      ...unlinkedDmUploadsWhere(cutoff),
      memberId,
      id: Option.match(after, { onNone: () => undefined, onSome: (gt) => ({ gt }) }),
    },
    select: { id: true, locationId: true },
    orderBy: { id: "asc" },
    take: DM_UPLOAD_LINK_BATCH_SIZE,
  });
  const messages = yield* db.memberChatMessage.findMany({
    where: {
      ...PUBLISHED_DM,
      id: { in: Array.filterMap(uploads, ({ locationId }) => Option.fromNullable(locationId)) },
      kind: "message",
    },
    select: { id: true, content: true },
  });

  const referencedByMessage = HashMap.fromIterable(
    Array.map(messages, ({ id, content }) => [id, getUploadAssetIds(content)] as const),
  );
  const links = Array.filterMap(uploads, ({ id, locationId }) =>
    pipe(
      Option.fromNullable(locationId),
      Option.filter((messageId) =>
        Option.exists(HashMap.get(referencedByMessage, messageId), Array.contains(id)),
      ),
      Option.map((messageId): UploadLink => ({ messageId, uploadId: id })),
    ),
  );
  const linked = yield* linkUploads(links).pipe(
    Effect.when(() => Array.isNonEmptyReadonlyArray(links)),
  );

  return {
    after: Option.orElse(
      Option.map(Array.last(uploads), ({ id }) => id),
      () => after,
    ),
    finished: uploads.length < DM_UPLOAD_LINK_BATCH_SIZE,
    linked: Option.getOrElse(linked, () => 0),
  };
});

export const processDmUploadLinks = Effect.fn("backfills.dmUploadLinks.process")(function* (
  request: ProcessBackfillOptions,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("memberId", request.target.id);

  const member = yield* db.member
    .findFirst({
      where: { id: request.target.id, organizationId: workspaceFilter(request.scope) },
      select: { id: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(member))
    return { status: "skipped", reason: "missing_or_out_of_scope" } as const;

  const memberId = member.value.id;
  const result = yield* Effect.iterate(
    { after: Option.none<string>(), finished: false, uploads: 0 },
    {
      while: ({ finished }) => !finished,
      body: (state) =>
        linkBatch({ memberId, cutoff: request.cutoff, after: state.after }).pipe(
          Effect.map((batch) => ({
            after: batch.after,
            finished: batch.finished,
            uploads: state.uploads + batch.linked,
          })),
        ),
    },
  );

  if (result.uploads === 0) return { status: "skipped", reason: "no_referenced_uploads" } as const;

  return { status: "succeeded", metrics: { uploads: result.uploads } } as const;
});
