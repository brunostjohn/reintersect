import { PrismaService } from "@reintersect/database/effect";
import { Effect } from "effect";

export interface AppStreamLogEntryRow {
  readonly id: string;
  readonly teamId: string;
  readonly appStreamId: string;
  readonly postId: string;
  readonly commentId: string | null;
  readonly createdAt: Date;
}

export const writeAppStreamLogEntries = Effect.fn("appStreams.writeLogEntries")(function* (
  entries: ReadonlyArray<AppStreamLogEntryRow>,
) {
  const db = yield* PrismaService;

  const written = yield* db.appStreamLogEntry.createMany({
    data: [...entries],
    skipDuplicates: true,
  });

  return written.count;
});
