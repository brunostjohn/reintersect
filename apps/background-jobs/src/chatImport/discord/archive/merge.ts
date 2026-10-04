import type { InspectedExportPart } from "#chatImport/discord/archive/types";
import { PrismaService } from "@reintersect/database";
import { readDceArchive } from "@reintersect/discord-export";
import { Array, Effect, Option } from "effect";
import {
  DISCORD_EXPORT_ENTRY_MAX_BYTES,
  DISCORD_PENDING_INSPECTION,
  DISCORD_READABLE_PARTS,
} from "#chatImport/discord/archive/constants";
import { compositeArchive, openDiscordExportPart } from "#chatImport/discord/archive/open";
import { writeArchiveSnapshot } from "#chatImport/discord/archive/snapshot";
import { loadActiveImport, transitionTrack } from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";

const completeArchiveSnapshot = Effect.fn("chatImport.discord.completeArchiveSnapshot")(function* (
  importId: string,
) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const completed = yield* transitionTrack({
    importId,
    track: "snapshot",
    from: ["idle", "queued", "running"],
    to: "completed",
  });

  if (!completed) return;

  yield* db.chatImport.updateMany({
    where: { id: importId, wizardStep: "connect" },
    data: { wizardStep: "circles" },
  });
  yield* transitionTrack({ importId, track: "proposal", from: ["idle"], to: "queued" });
  yield* scheduling.proposal({ importId, request: 0 });
});

interface MergeInspectedPartsOptions {
  readonly importId: string;
  readonly current: Option.Option<InspectedExportPart>;
  readonly nowMs: number;
}

export const mergeInspectedParts = Effect.fn("chatImport.discord.mergeInspectedParts")(function* ({
  importId,
  current,
  nowMs,
}: MergeInspectedPartsOptions) {
  const db = yield* PrismaService;

  const active = yield* loadActiveImport(importId);
  const pending = yield* db.chatImportExportPart.count({
    where: { importId, status: { in: [...DISCORD_PENDING_INSPECTION] } },
  });

  if (Option.isNone(active) || pending > 0) return false;

  const others = yield* db.chatImportExportPart.findMany({
    where: {
      importId,
      status: { in: [...DISCORD_READABLE_PARTS] },
      objectDeletedAt: null,
      id: { notIn: Option.toArray(Option.map(current, (part) => part.opened.partId)) },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, objectKey: true, fileName: true },
  });

  if (Option.isNone(current) && Array.isEmptyReadonlyArray(others)) return false;

  const opened = yield* Effect.forEach(others, openDiscordExportPart);
  const parts = [...opened, ...Option.toArray(Option.map(current, (part) => part.opened))];
  const merged = yield* Option.match(
    Option.filter(current, () => Array.isEmptyReadonlyArray(opened)),
    {
      onSome: ({ archive, scan }) => Effect.succeed({ archive, scan }),
      onNone: () => {
        const archive = compositeArchive(parts);

        return Effect.map(
          readDceArchive({ archive, maxEntryBytes: DISCORD_EXPORT_ENTRY_MAX_BYTES }),
          (scan) => ({ archive, scan }),
        );
      },
    },
  );
  const imported = active.value;

  yield* Effect.annotateCurrentSpan({ "chat_import.discord.merged_parts": parts.length });
  yield* writeArchiveSnapshot({ imported, ...merged, nowMs });
  yield* completeArchiveSnapshot(importId).pipe(
    Effect.when(() => imported.source === "export" && imported.snapshotStatus !== "completed"),
  );

  return true;
});
