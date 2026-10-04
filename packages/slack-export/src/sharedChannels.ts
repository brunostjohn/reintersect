import type { ZipArchive } from "@reintersect/chat-import/zip";
import type { DayFile } from "./types.ts";
import { Array, Effect, HashMap, Option, Order, Predicate, pipe, String } from "effect";
import { decodeJsonArray, SlackMessageTeamsSchema } from "./schema.ts";

const SHARED_SCAN_DAY_FILES = 7;

const SHARED_SCAN_MAX_BYTES = 16 * 1024 * 1024;

const SHARED_SCAN_CONCURRENCY = 8;

const SHARED_CHANNEL_PREFIX = "ext-";

type MessageTeams = typeof SlackMessageTeamsSchema.Type;

const teamsOf = ({ user_team, source_team, user_profile }: MessageTeams) =>
  pipe(
    [user_team, source_team, user_profile?.team],
    Array.filter(Predicate.isString),
    Array.filter(String.isNonEmpty),
  );

interface ReadDayFileTeamsOptions {
  readonly archive: ZipArchive;
  readonly dayFile: DayFile;
}

const readDayFileTeams = ({ archive, dayFile }: ReadDayFileTeamsOptions) =>
  archive.readEntry(dayFile.entryName, { maxBytes: SHARED_SCAN_MAX_BYTES }).pipe(
    Effect.flatMap((bytes) =>
      decodeJsonArray(SlackMessageTeamsSchema, new TextDecoder().decode(bytes)),
    ),
    Effect.map(({ values }) => Array.flatMap(values, teamsOf)),
    Effect.catchTags({
      ParseError: () => Effect.succeed<ReadonlyArray<string>>([]),
      ZipEntryTooLargeError: () => Effect.succeed<ReadonlyArray<string>>([]),
    }),
  );

const mostCommonTeam = (teamsByFolder: ReadonlyMap<string, ReadonlyArray<string>>) => {
  const counts = Array.reduce(
    Array.flatten(Array.fromIterable(teamsByFolder.values())),
    HashMap.empty<string, number>(),
    (acc, teamId) =>
      HashMap.modifyAt(acc, teamId, (count) => Option.some(Option.getOrElse(count, () => 0) + 1)),
  );

  return pipe(
    HashMap.toEntries(counts),
    Array.sort(Order.reverse(Order.mapInput(Order.number, ([, count]: [string, number]) => count))),
    Array.head,
    Option.map(([teamId]) => teamId),
  );
};

interface ScanSharedTeamsOptions {
  readonly archive: ZipArchive;
  readonly dayFilesByFolder: ReadonlyMap<string, ReadonlyArray<DayFile>>;
  readonly exportTeamId: Option.Option<string>;
}

export const scanSharedTeams = Effect.fn("slackExport.scanSharedTeams")(function* ({
  archive,
  dayFilesByFolder,
  exportTeamId,
}: ScanSharedTeamsOptions) {
  const scanned = yield* Effect.forEach(
    Array.fromIterable(dayFilesByFolder.entries()),
    ([folder, dayFiles]) =>
      Effect.forEach(Array.takeRight(dayFiles, SHARED_SCAN_DAY_FILES), (dayFile) =>
        readDayFileTeams({ archive, dayFile }),
      ).pipe(Effect.map((teams) => [folder, Array.dedupe(Array.flatten(teams))] as const)),
    { concurrency: SHARED_SCAN_CONCURRENCY },
  );
  const teamsByFolder = new Map(scanned);
  const homeTeamId = Option.orElse(exportTeamId, () => mostCommonTeam(teamsByFolder));

  yield* Effect.annotateCurrentSpan({ "slackExport.sharedScanFolders": scanned.length });

  return new Map(
    Array.map(
      scanned,
      ([folder, teams]) =>
        [
          folder,
          Option.match(homeTeamId, {
            onNone: (): ReadonlyArray<string> => [],
            onSome: (home) =>
              pipe(
                Array.filter(teams, (teamId) => teamId !== home),
                Array.sort(Order.string),
              ),
          }),
        ] as const,
    ),
  ) satisfies ReadonlyMap<string, ReadonlyArray<string>>;
});

export const looksShared = (name: string, sharedWithTeamIds: ReadonlyArray<string>) =>
  sharedWithTeamIds.length > 0 || name.startsWith(SHARED_CHANNEL_PREFIX);
