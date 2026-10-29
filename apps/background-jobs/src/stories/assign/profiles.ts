import type { ProfileAddition } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, HashMap, Option, pipe, Record, Schema } from "effect";

const LockedProfilesSchema = Schema.Array(
  Schema.Struct({
    storyId: Schema.String,
    centroid: Schema.Array(Schema.Number),
    unitCount: Schema.Number,
  }),
);

interface ThemeProfile {
  readonly centroid: ReadonlyArray<number>;
  readonly unitCount: number;
}

const EMPTY_PROFILE: ThemeProfile = { centroid: [], unitCount: 0 };

const weightedMean = (profile: ThemeProfile, { vector, weight }: ProfileAddition) =>
  profile.unitCount > 0 && profile.centroid.length === vector.length
    ? {
        centroid: Array.zipWith(
          profile.centroid,
          vector,
          (mean, value) =>
            (mean * profile.unitCount + value * weight) / (profile.unitCount + weight),
        ),
        unitCount: profile.unitCount + weight,
      }
    : { centroid: vector, unitCount: weight };

export const foldIntoProfiles = Effect.fn("stories.assign.foldIntoProfiles")(function* (
  additions: ReadonlyArray<ProfileAddition>,
) {
  const db = yield* PrismaService;

  const vectorsByStory = pipe(
    additions,
    Array.filter(({ vector, weight }) => vector.length > 0 && weight > 0),
    Array.groupBy(({ storyId }) => storyId),
    Record.toEntries,
  );
  const storyIds = Array.map(vectorsByStory, ([storyId]) => storyId);

  if (!Array.isNonEmptyReadonlyArray(storyIds)) return 0;

  yield* db.$transaction(
    Effect.gen(function* () {
      const locked = yield* db.$queryRaw(Prisma.sql`
        SELECT "storyId", "centroid", "unitCount" FROM "StoryThemeProfile"
        WHERE "storyId" = ANY(${storyIds}::text[])
        ORDER BY "storyId"
        FOR UPDATE
      `);
      const profiles = yield* Schema.decodeUnknown(LockedProfilesSchema)(locked).pipe(Effect.orDie);
      const current = HashMap.fromIterable(
        Array.map(profiles, ({ storyId, centroid, unitCount }) => [
          storyId,
          { centroid, unitCount },
        ]),
      );
      const folded = Array.map(vectorsByStory, ([storyId, group]) => ({
        storyId,
        ...Array.reduce(
          group,
          Option.getOrElse(HashMap.get(current, storyId), () => EMPTY_PROFILE),
          weightedMean,
        ),
      }));

      yield* db.$executeRaw(Prisma.sql`
        INSERT INTO "StoryThemeProfile" ("storyId", "centroid", "unitCount", "updatedAt")
        SELECT
          input."storyId",
          ARRAY(
            SELECT element."value"::double precision
            FROM jsonb_array_elements_text(input."centroid")
              WITH ORDINALITY AS element("value", "position")
            ORDER BY element."position"
          ),
          input."unitCount",
          (now() AT TIME ZONE 'UTC')
        FROM jsonb_to_recordset(${JSON.stringify(folded)}::jsonb)
          AS input("storyId" text, "centroid" jsonb, "unitCount" integer)
        ON CONFLICT ("storyId") DO UPDATE SET
          "centroid" = EXCLUDED."centroid",
          "unitCount" = EXCLUDED."unitCount",
          "updatedAt" = EXCLUDED."updatedAt"
      `);
    }),
  );

  return storyIds.length;
});
