import type { ReadSandboxFile } from "./types";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { PrismaConnectionError, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Layer, pipe, Schema } from "effect";

type Row = Readonly<Record<string, unknown>>;

type Where = Readonly<Record<string, unknown>>;

export type ActivityOperation =
  | "task.upsert"
  | "task.updateMany"
  | "partChunk.create"
  | "outputChunk.createMany";

interface Upsert {
  readonly where: {
    readonly conversationId_toolCallId: {
      readonly conversationId: string;
      readonly toolCallId: string;
    };
  };
  readonly create: Row;
}

interface Write {
  readonly where: Where;
  readonly data: Row;
}

interface Create {
  readonly data: Row;
}

interface CreateMany {
  readonly data: ReadonlyArray<Row>;
}

export interface ActivityTestDatabase {
  readonly layer: Layer.Layer<PrismaService>;
  readonly tasks: () => ReadonlyArray<Row>;
  readonly task: (toolCallId: string) => Row | undefined;
  readonly partChunks: (taskId: string) => ReadonlyArray<Row>;
  readonly outputChunks: (taskId: string) => ReadonlyArray<Row>;
  readonly calls: () => ReadonlyArray<ActivityOperation>;
  readonly activityWrites: () => ReadonlyArray<Row>;
  readonly failing: Set<ActivityOperation>;
  readonly seedTask: (row: Row) => void;
}

const matchesCondition = (value: unknown, condition: unknown) => {
  if (condition !== null && typeof condition === "object" && "in" in condition) {
    return Array.contains(condition.in as ReadonlyArray<unknown>, value);
  }

  return value === condition;
};

const matches = (row: Row, where: Where) =>
  Object.entries(where).every(([key, condition]) => matchesCondition(row[key], condition));

export const makeActivityTestDatabase = (): ActivityTestDatabase => {
  const tasks: Row[] = [];
  const partChunks: Row[] = [];
  const outputChunks: Row[] = [];
  const calls: ActivityOperation[] = [];
  const activityWrites: Row[] = [];
  const failing = new Set<ActivityOperation>();

  const attempt = <A>(operation: ActivityOperation, run: () => A) =>
    Effect.suspend(() => {
      calls.push(operation);

      return failing.has(operation)
        ? Effect.fail(
            new PrismaConnectionError({
              cause: new Prisma.PrismaClientKnownRequestError("Timed out fetching a connection", {
                code: "P2024",
                clientVersion: "7",
              }),
              operation,
              model: "MemberAgentConversationTask",
            }),
          )
        : Effect.sync(run);
    });

  const uniqueCursor = (chunks: ReadonlyArray<Row>, row: Row) => {
    if (chunks.some((chunk) => chunk.taskId === row.taskId && chunk.cursor === row.cursor)) {
      throw new Error("Unique constraint failed on taskId, cursor");
    }
  };

  const prisma = {
    memberAgentConversationTask: {
      upsert: ({ where, create }: Upsert) =>
        attempt("task.upsert", () => {
          const { conversationId, toolCallId } = where.conversationId_toolCallId;
          const existing = tasks.find(
            (task) => task.conversationId === conversationId && task.toolCallId === toolCallId,
          );

          if (existing !== undefined) return { id: existing.id };

          const row = {
            id: `task-${tasks.length + 1}`,
            state: "Running",
            summary: null,
            activity: null,
            finishedAt: null,
            ...create,
          };

          tasks.push(row);

          return { id: row.id };
        }),
      updateMany: ({ where, data }: Write) =>
        attempt("task.updateMany", () => {
          const hits = tasks.filter((row) => matches(row, where));

          if ("activity" in data && Object.keys(data).length === 1) activityWrites.push(data);
          for (const row of hits) tasks[tasks.indexOf(row)] = { ...row, ...data };

          return { count: hits.length };
        }),
    },
    memberAgentConversationTaskPartChunk: {
      create: ({ data }: Create) =>
        attempt("partChunk.create", () => {
          uniqueCursor(partChunks, data);
          partChunks.push(data);

          return { id: `part-${partChunks.length}` };
        }),
    },
    memberAgentConversationTaskOutputChunk: {
      createMany: ({ data }: CreateMany) =>
        attempt("outputChunk.createMany", () => {
          for (const row of data) uniqueCursor(outputChunks, row);
          outputChunks.push(...data);

          return { count: data.length };
        }),
    },
  };

  return {
    layer: Layer.succeed(PrismaService, prisma as never),
    tasks: () => [...tasks],
    task: (toolCallId) => tasks.find((row) => row.toolCallId === toolCallId),
    partChunks: (taskId) =>
      pipe(
        partChunks,
        Array.filter((chunk) => chunk.taskId === taskId),
      ),
    outputChunks: (taskId) =>
      pipe(
        outputChunks,
        Array.filter((chunk) => chunk.taskId === taskId),
      ),
    calls: () => [...calls],
    activityWrites: () => [...activityWrites],
    failing,
    seedTask: (row) => {
      tasks.push(row);
    },
  };
};

const FIXTURES_DIRECTORY = fileURLToPath(new URL("../__fixtures__", import.meta.url));

const FixturePart = Schema.parseJson(
  Schema.Struct({ type: Schema.String, rawValue: Schema.optional(Schema.Unknown) }),
);

export const loadRawValues = (name: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    const text = yield* fs.readFileString(`${FIXTURES_DIRECTORY}/${name}.ndjson`);

    return pipe(
      text.split("\n"),
      Array.filter((line) => line.length > 0),
      Array.map((line) => Schema.decodeUnknownSync(FixturePart)(line)),
      Array.filter((part) => part.type === "raw"),
      Array.map((part) => part.rawValue),
    );
  }).pipe(Effect.provide(BunContext.layer));

interface SandboxRead {
  readonly path: string;
  readonly fromByte: number;
}

class SandboxFileMissingError extends Schema.TaggedError<SandboxFileMissingError>()(
  "SandboxFileMissingError",
  { path: Schema.String },
) {}

export interface SandboxFilesFixture {
  readonly files: Map<string, string>;
  readonly reads: SandboxRead[];
  readonly readSandboxFile: ReadSandboxFile<SandboxFileMissingError>;
}

export const makeSandboxFiles = (): SandboxFilesFixture => {
  const files = new Map<string, string>();
  const reads: SandboxRead[] = [];

  return {
    files,
    reads,
    readSandboxFile: (path, fromByte) =>
      Effect.suspend(() => {
        reads.push({ path, fromByte });

        const file = files.get(path);

        if (file === undefined) return Effect.fail(new SandboxFileMissingError({ path }));

        const bytes = Buffer.from(file).subarray(fromByte);

        return Effect.succeed({ content: bytes.toString("utf8"), size: bytes.length });
      }),
  };
};
