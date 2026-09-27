import { PrismaService } from "@reintersect/database";
import { Array, Effect, Layer, Option, pipe } from "effect";

type Row = Readonly<Record<string, unknown>>;

type Where = Readonly<Record<string, unknown>>;

export interface VideoSeed {
  readonly fileUploadId: string;
  readonly createdAt?: Date;
  readonly video?: Row;
  readonly file?: Row;
}

const MEMBER = { id: "member_1", userId: "user_1", organizationId: "org_1" };

const videoDefaults = (fileUploadId: string, createdAt: Date): Row => ({
  fileUploadId,
  orgId: MEMBER.organizationId,
  muxUploadId: null,
  muxAssetId: null,
  playbackId: null,
  status: "Uploading",
  errorMessage: null,
  durationMs: null,
  aspectRatio: null,
  resolutionTier: null,
  transcriptStatus: "Pending",
  transcriptTrackId: null,
  staticRenditionStatus: "Pending",
  createdAt,
});

const fileDefaults = (id: string, createdAt: Date): Row => ({
  id,
  memberId: MEMBER.id,
  bucket: "mux",
  status: "Pending",
  transformStatus: null,
  createdAt,
});

const isOperator = (condition: unknown): condition is Where =>
  condition !== null && typeof condition === "object" && !(condition instanceof Date);

const matchesValue = (value: unknown, condition: unknown) => {
  if (!isOperator(condition)) return value === condition;
  if ("in" in condition) return Array.contains(condition.in as ReadonlyArray<unknown>, value);
  if ("notIn" in condition)
    return value !== null && !Array.contains(condition.notIn as ReadonlyArray<unknown>, value);
  if ("not" in condition) return value !== null && value !== condition.not;
  return false;
};

export const makeVideoTestDatabase = () => {
  const videos = new Map<string, Row>();
  const files = new Map<string, Row>();

  const matches = (row: Row, where: Where): boolean =>
    Object.entries(where).every(([key, condition]) => {
      if (key === "OR") return (condition as ReadonlyArray<Where>).some((or) => matches(row, or));
      if (key === "AND")
        return (condition as ReadonlyArray<Where>).every((and) => matches(row, and));
      if (key === "fileUpload")
        return matches(files.get(row.fileUploadId as string) ?? {}, condition as Where);
      return matchesValue(row[key], condition);
    });

  const updateMany =
    (table: Map<string, Row>) =>
    ({ where, data }: { where: Where; data: Row }) =>
      Effect.sync(() => {
        const hits = pipe(
          Array.fromIterable(table.entries()),
          Array.filter(([, row]) => matches(row, where)),
        );

        for (const [key, row] of hits) {
          table.set(key, { ...row, ...data });
        }

        return { count: hits.length };
      });

  const prisma = {
    $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
    videoAsset: {
      findUnique: ({ where }: { where: Where }) =>
        Effect.sync(() =>
          pipe(
            Array.fromIterable(videos.values()),
            Array.findFirst((row) => matches(row, where)),
            Option.getOrNull,
          ),
        ),
      updateMany: updateMany(videos),
    },
    fileUpload: {
      findUnique: ({ where }: { where: { id: string } }) =>
        Effect.sync(() =>
          pipe(
            Option.fromNullable(files.get(where.id)),
            Option.map((file) => ({
              ...file,
              member: MEMBER,
              videoAsset: videos.get(where.id) ?? null,
            })),
            Option.getOrNull,
          ),
        ),
      updateMany: updateMany(files),
    },
  };

  const seed = ({ fileUploadId, createdAt = new Date(0), video, file }: VideoSeed) =>
    Effect.sync(() => {
      videos.set(fileUploadId, { ...videoDefaults(fileUploadId, createdAt), ...video });
      files.set(fileUploadId, { ...fileDefaults(fileUploadId, createdAt), ...file });
    });

  return {
    layer: Layer.succeed(PrismaService, prisma as never),
    seed,
    video: (fileUploadId: string) => Effect.sync(() => videos.get(fileUploadId)),
    file: (fileUploadId: string) => Effect.sync(() => files.get(fileUploadId)),
  };
};
