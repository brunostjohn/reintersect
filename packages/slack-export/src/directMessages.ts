import type { ZipArchive } from "@reintersect/chat-import/zip";
import type { ExportLayout } from "./layout.ts";
import type { SnapshotDirectMessage } from "./types.ts";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { readManifestArray } from "./manifestEntries.ts";
import { lenient } from "./schema.ts";

const SlackExportDirectMessageSchema = Schema.Struct({
  id: Schema.String,
  members: Schema.Array(Schema.String),
  created: lenient(Schema.Number),
});

const SlackExportGroupDmSchema = Schema.Struct({
  id: Schema.String,
  name: lenient(Schema.String),
  members: lenient(Schema.Array(Schema.String)),
});

type SlackExportDirectMessage = typeof SlackExportDirectMessageSchema.Type;

const toSnapshotDirectMessage = ({ id, members, created }: SlackExportDirectMessage) =>
  pipe(
    Option.all([Array.get(members, 0), Array.get(members, 1)] as const),
    Option.filter(([first, second]) => members.length === 2 && first !== second),
    Option.map(
      (memberSourceIds): SnapshotDirectMessage => ({
        sourceDmId: id,
        memberSourceIds,
        createdAt: created ? new Date(created * 1000) : null,
      }),
    ),
  );

interface ReadDirectMessagesOptions {
  readonly archive: ZipArchive;
  readonly layout: ExportLayout;
}

export const readDirectMessages = Effect.fn("slackExport.readDirectMessages")(function* ({
  archive,
  layout,
}: ReadDirectMessagesOptions) {
  const [dms, mpims] = yield* Effect.all([
    readManifestArray({
      archive,
      entryName: layout.manifests.dms,
      schema: SlackExportDirectMessageSchema,
    }),
    readManifestArray({
      archive,
      entryName: layout.manifests.mpims,
      schema: SlackExportGroupDmSchema,
    }),
  ]);

  return {
    directMessages: Array.filterMap(dms, toSnapshotDirectMessage),
    groupDmCount: mpims.length,
  };
});
