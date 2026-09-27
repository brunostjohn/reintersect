import { PrismaService } from "@reintersect/database";
import { Array, Effect, Layer, Option, pipe } from "effect";

type Row = Readonly<Record<string, unknown>>;

type Where = Readonly<Record<string, unknown>>;

interface Write {
  readonly where: Where;
  readonly data: Row;
}

interface ByFileUpload {
  readonly fileUploadId: string;
}

interface FileWhere {
  readonly where: { readonly id: string };
}

interface VideoWrite {
  readonly where: ByFileUpload;
  readonly data: Row;
}

interface VideoUpsert {
  readonly where: ByFileUpload;
  readonly create: Row;
  readonly update: Row;
}

interface CueDelete {
  readonly where: ByFileUpload;
}

interface CueCreate {
  readonly data: ReadonlyArray<Row>;
}

export const TEST_MEMBER = { id: "member_1", userId: "user_1", organizationId: "org_1" };

const isOperator = (condition: unknown): condition is Where =>
  condition !== null && typeof condition === "object" && !(condition instanceof Date);

const matchesValue = (value: unknown, condition: unknown) => {
  if (!isOperator(condition)) return value === condition;
  if ("in" in condition) return Array.contains(condition.in as ReadonlyArray<unknown>, value);
  if ("not" in condition) return value !== null && value !== condition.not;
  return false;
};

const matches = (row: Row, where: Where): boolean =>
  Object.entries(where).every(([key, condition]) => {
    if (key === "OR") return (condition as ReadonlyArray<Where>).some((or) => matches(row, or));
    if (key === "AND") return (condition as ReadonlyArray<Where>).every((and) => matches(row, and));
    return matchesValue(row[key], condition);
  });

export const makeVideoJobTestDatabase = () => {
  const files = new Map<string, Row>();
  const videos = new Map<string, Row>();
  const cues = new Map<string, ReadonlyArray<Row>>();
  const derivativeResets: string[] = [];

  const updateMany =
    (table: Map<string, Row>) =>
    ({ where, data }: Write) =>
      Effect.sync(() => {
        const hits = Array.filter(Array.fromIterable(table.entries()), ([, row]) =>
          matches(row, where),
        );

        for (const [key, row] of hits) {
          table.set(key, { ...row, ...data });
        }

        return { count: hits.length };
      });

  const findVideo = (where: Where) =>
    pipe(
      Array.fromIterable(videos.values()),
      Array.findFirst((row) => matches(row, where)),
      Option.map((row) => ({
        ...row,
        fileUpload: {
          bucket: files.get(row.fileUploadId as string)?.bucket ?? null,
          member: TEST_MEMBER,
        },
      })),
      Option.getOrNull,
    );

  const prisma = {
    $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
    fileUpload: {
      findUnique: ({ where }: FileWhere) =>
        Effect.sync(() =>
          pipe(
            Option.fromNullable(files.get(where.id)),
            Option.map((file) => ({
              ...file,
              member: TEST_MEMBER,
              videoAsset: videos.get(where.id) ?? null,
            })),
            Option.getOrNull,
          ),
        ),
      updateMany: updateMany(files),
    },
    videoAsset: {
      findUnique: ({ where }: Pick<Write, "where">) => Effect.sync(() => findVideo(where)),
      upsert: ({ where, create, update }: VideoUpsert) =>
        Effect.sync(() => {
          const existing = videos.get(where.fileUploadId);
          const row =
            existing === undefined
              ? { transcriptStatus: "Pending", ...create }
              : { ...existing, ...update };

          videos.set(where.fileUploadId, row);

          return row;
        }),
      update: ({ where, data }: VideoWrite) =>
        Effect.sync(() => {
          const row = { ...videos.get(where.fileUploadId), ...data };

          videos.set(where.fileUploadId, row);

          return row;
        }),
      updateMany: updateMany(videos),
    },
    videoAssetTranscriptCue: {
      deleteMany: ({ where }: CueDelete) => Effect.sync(() => cues.delete(where.fileUploadId)),
      createMany: ({ data }: CueCreate) =>
        Effect.sync(() => {
          for (const cue of data) {
            const fileUploadId = cue.fileUploadId as string;

            cues.set(fileUploadId, [...(cues.get(fileUploadId) ?? []), cue]);
          }

          return { count: data.length };
        }),
    },
    fileUploadDerivative: {
      updateMany: ({ where }: Write) =>
        Effect.sync(() => {
          derivativeResets.push(where.fileUploadId as string);

          return { count: 1 };
        }),
    },
  };

  return {
    layer: Layer.succeed(PrismaService, prisma as never),
    seedFile: (id: string, file: Row) => Effect.sync(() => files.set(id, { id, ...file })),
    seedVideo: (fileUploadId: string, video: Row) =>
      Effect.sync(() => videos.set(fileUploadId, { fileUploadId, ...video })),
    video: (fileUploadId: string) => Effect.sync(() => videos.get(fileUploadId)),
    cues: (fileUploadId: string) => Effect.sync(() => cues.get(fileUploadId) ?? []),
    derivativeResets: Effect.sync(() => [...derivativeResets]),
  };
};
