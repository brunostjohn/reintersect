import type { JSONContent } from "@tiptap/core";
import type { ClaimedImportFile } from "#chatImport/fileQueue";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Effect, HashMap, Option, Schema } from "effect";
import { replaceSlackFileLink, slackFileNode } from "#chatImport/promotionContent";
import { scheduleDirectMessageSearchSync } from "#chatImport/slack/dmSearch";

const ChunkFiles = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    firstMessageId: Schema.String,
    name: Schema.String,
    mimetype: Schema.String,
    sizeBytes: Schema.Number,
    permalink: Schema.NullOr(Schema.String),
    status: Schema.String,
    fileUploadId: Schema.NullOr(Schema.String),
  }),
);

export type ChunkFile = (typeof ChunkFiles.Type)[number];

export interface PlacedDirectMessage {
  readonly rowId: string;
  readonly messageId: string;
  readonly fromMemberId: string;
}

interface LockChunkFilesOptions {
  readonly importId: string;
  readonly rowIds: ReadonlyArray<string>;
}

export const lockChunkFiles = Effect.fn("chatImport.lockDmChunkFiles")(function* ({
  importId,
  rowIds,
}: LockChunkFilesOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(Prisma.sql`
    SELECT "id", "firstMessageId", "name", "mimetype", "sizeBytes", "permalink",
      "status"::text AS "status", "fileUploadId"
    FROM "ChatImportFile"
    WHERE "importId" = ${importId} AND "firstMessageId" = ANY(${rowIds}::text[])
    ORDER BY "firstMessageId", "sourceFileId"
    FOR NO KEY UPDATE
  `);

  return yield* Schema.decodeUnknown(ChunkFiles)(rows).pipe(Effect.orDie);
});

const uploadedFileId = (file: ChunkFile) =>
  Option.filter(Option.fromNullable(file.fileUploadId), () => file.status === "uploaded");

const slackFileLinkNode = (name: string, permalink: string) =>
  paragraphNode([textNode(name, [{ type: "link", attrs: { href: permalink } }])]);

export const fileSection = (files: ReadonlyArray<ChunkFile>) =>
  Array.filterMap(files, (file) =>
    Option.match(uploadedFileId(file), {
      onSome: (fileUploadId) => Option.some(slackFileNode({ ...file, fileUploadId })),
      onNone: () =>
        Option.map(Option.fromNullable(file.permalink), (permalink) =>
          slackFileLinkNode(file.name, permalink),
        ),
    }),
  );

interface PlaceChunkFilesOptions {
  readonly files: ReadonlyArray<ChunkFile>;
  readonly placed: ReadonlyArray<PlacedDirectMessage>;
}

export const placeChunkFiles = Effect.fn("chatImport.placeDmChunkFiles")(function* ({
  files,
  placed,
}: PlaceChunkFilesOptions) {
  const db = yield* PrismaService;

  const byRow = HashMap.fromIterable(
    Array.map(placed, (message) => [message.rowId, message] as const),
  );
  const attached = Array.filterMap(files, (file) =>
    Option.all({
      id: uploadedFileId(file),
      message: HashMap.get(byRow, file.firstMessageId),
    }),
  );
  const pendingIds = Array.map(
    Array.filter(
      files,
      (file) => file.status === "pending" && HashMap.has(byRow, file.firstMessageId),
    ),
    ({ id }) => id,
  );

  if (Array.isNonEmptyReadonlyArray(attached)) {
    yield* db.$executeRaw(Prisma.sql`
      UPDATE "fileUploads" AS f
      SET "uploadLocation" = 'Message'::"UploadLocation",
        "locationId" = v.message_id,
        "memberChatMessageId" = v.message_id,
        "memberId" = v.member_id,
        "updatedAt" = (now() AT TIME ZONE 'UTC')
      FROM unnest(
        ${Array.map(attached, ({ id }) => id)}::text[],
        ${Array.map(attached, ({ message }) => message.messageId)}::text[],
        ${Array.map(attached, ({ message }) => message.fromMemberId)}::text[]
      ) AS v(id, message_id, member_id)
      WHERE f."id" = v.id
    `);
  }

  if (Array.isNonEmptyReadonlyArray(pendingIds)) {
    yield* db.chatImportFile.updateMany({
      where: { id: { in: pendingIds } },
      data: { priority: 0 },
    });
  }
});

interface PatchedDocumentOptions {
  readonly content: JSONContent;
  readonly permalink: string;
  readonly node: JSONContent;
}

const patchedDocument = ({ content, permalink, node }: PatchedDocumentOptions) => {
  const patched = replaceSlackFileLink(content, { permalink, node });

  if (patched === content) return Effect.succeed(Option.none<JSONContent>());

  return validateTiptapDocument({ type: "messages", document: patched }).pipe(Effect.option);
};

export interface AttachDirectMessageFileOptions {
  readonly file: Pick<ClaimedImportFile, "firstMessageId" | "name" | "mimetype" | "permalink">;
  readonly fileUploadId: string;
  readonly sizeBytes: number;
}

export const attachDirectMessageFile = Effect.fn("chatImport.attachDirectMessageFile")(function* ({
  file,
  fileUploadId,
  sizeBytes,
}: AttachDirectMessageFileOptions) {
  const db = yield* PrismaService;

  const staged = yield* db.chatImportDirectMessage.findUnique({
    where: { id: file.firstMessageId },
    select: { materializedMessageId: true },
  });
  const target = Option.all({
    messageId: Option.flatMap(Option.fromNullable(staged), ({ materializedMessageId }) =>
      Option.fromNullable(materializedMessageId),
    ),
    permalink: Option.fromNullable(file.permalink),
  });

  if (Option.isNone(target)) return;

  const { messageId, permalink } = target.value;
  const node = slackFileNode({ fileUploadId, name: file.name, mimetype: file.mimetype, sizeBytes });
  const attached = yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.$queryRaw(
        Prisma.sql`SELECT "id" FROM "MemberChatMessage" WHERE "id" = ${messageId} FOR UPDATE`,
      );

      const message = yield* db.memberChatMessage
        .findUnique({ where: { id: messageId }, select: { content: true, fromMemberId: true } })
        .pipe(Effect.map(Option.fromNullable));
      const patched = yield* Effect.transposeMapOption(message, ({ content }) =>
        patchedDocument({ content, permalink, node }),
      );
      const update = Option.all({ message, content: Option.flatten(patched) });

      if (Option.isNone(update)) return false;

      yield* db.memberChatMessage.update({
        where: { id: messageId },
        data: { content: update.value.content },
      });
      yield* db.fileUpload.update({
        where: { id: fileUploadId },
        data: {
          uploadLocation: "Message",
          locationId: messageId,
          memberChatMessageId: messageId,
          memberId: update.value.message.fromMemberId,
        },
      });

      return true;
    }),
  );

  if (attached) yield* scheduleDirectMessageSearchSync([messageId]);
});
