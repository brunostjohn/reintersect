import type { AnalyticsService } from "@reintersect/effect/services";
import type { PosthogTest } from "@reintersect/effect/test";
import type { HarnessActivityRecorder, HarnessActivityTurn, ReadSandboxFile } from "./types";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { PrismaConnectionError, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { Array, Effect, Layer, Option, pipe, Schema } from "effect";

type Row = Readonly<Record<string, unknown>>;

type Where = Readonly<Record<string, unknown>>;

export type ActivityOperation =
  | "task.upsert"
  | "task.updateMany"
  | "task.findUnique"
  | "task.findFirst"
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

interface Find {
  readonly where: Where;
}

interface CreateMany {
  readonly data: ReadonlyArray<Row>;
}

export interface ActivityTestDatabase {
  readonly layer: Layer.Layer<PrismaService | AnalyticsService | PosthogTest>;
  readonly tasks: () => ReadonlyArray<Row>;
  readonly task: (toolCallId: string) => Row | undefined;
  readonly outputChunks: (taskId: string) => ReadonlyArray<Row>;
  readonly calls: () => ReadonlyArray<ActivityOperation>;
  readonly activityWrites: () => ReadonlyArray<Row>;
  readonly failing: Set<ActivityOperation>;
  readonly failingUntagged: Set<ActivityOperation>;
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
  const outputChunks: Row[] = [];
  const calls: ActivityOperation[] = [];
  const activityWrites: Row[] = [];
  const failing = new Set<ActivityOperation>();
  const failingUntagged = new Set<ActivityOperation>();

  const attempt = <A>(operation: ActivityOperation, run: () => A) =>
    Effect.suspend(() => {
      calls.push(operation);

      if (failingUntagged.has(operation)) {
        return Effect.fail(
          new Prisma.PrismaClientKnownRequestError("Transaction already closed", {
            code: "P2028",
            clientVersion: "7",
          }) as never,
        );
      }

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
            harnessAgentId: null,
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
      findUnique: () => attempt("task.findUnique", () => null),
      findFirst: ({ where }: Find) =>
        attempt("task.findFirst", () =>
          Option.match(
            Array.findLast(tasks, (task) => matches(task, where)),
            {
              onNone: () => null,
              onSome: ({ id, state, finishedAt }) => ({ id, state, finishedAt }),
            },
          ),
        ),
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
    layer: Layer.merge(Layer.succeed(PrismaService, prisma as never), AnalyticsTestLayer),
    tasks: () => [...tasks],
    task: (toolCallId) => tasks.find((row) => row.toolCallId === toolCallId),
    outputChunks: (taskId) =>
      pipe(
        outputChunks,
        Array.filter((chunk) => chunk.taskId === taskId),
      ),
    calls: () => [...calls],
    activityWrites: () => [...activityWrites],
    failing,
    failingUntagged,
    seedTask: (row) => {
      tasks.push({ commandId: null, ...row });
    },
  };
};

export const ACTIVITY_TEST_TURN = {
  streamId: "stream-1",
  agentKind: "claudeCode",
  user: { userId: "user-1", memberId: "member-1", orgId: "org-1" },
} satisfies Pick<HarnessActivityTurn, "streamId" | "agentKind" | "user">;

const FIXTURES_DIRECTORY = fileURLToPath(new URL("../__fixtures__", import.meta.url));

const FixturePart = Schema.parseJson(
  Schema.Struct({ type: Schema.String, rawValue: Schema.optional(Schema.Unknown) }),
);

const ReplayedPart = Schema.parseJson(
  Schema.Union(
    Schema.Struct({ type: Schema.Literal("raw"), rawValue: Schema.Unknown }),
    Schema.Struct({
      type: Schema.Literal("tool-call"),
      toolCallId: Schema.String,
      toolName: Schema.String,
      input: Schema.Unknown,
    }),
  ),
);

const fixtureLines = (name: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    const text = yield* fs.readFileString(`${FIXTURES_DIRECTORY}/${name}.ndjson`);

    return Array.filter(text.split("\n"), (line) => line.length > 0);
  }).pipe(Effect.provide(BunContext.layer));

export const loadRawValues = (name: string) =>
  Effect.map(fixtureLines(name), (lines) =>
    pipe(
      lines,
      Array.map((line) => Schema.decodeUnknownSync(FixturePart)(line)),
      Array.filter((part) => part.type === "raw"),
      Array.map((part) => part.rawValue),
    ),
  );

export const replayFixture = (recorder: HarnessActivityRecorder, name: string) =>
  Effect.gen(function* () {
    const lines = yield* fixtureLines(name);
    const parts = Array.filterMap(lines, (line) => Schema.decodeUnknownOption(ReplayedPart)(line));

    yield* Effect.forEach(
      parts,
      (part) => (part.type === "raw" ? recorder.onRaw(part.rawValue) : recorder.onToolCall(part)),
      { discard: true },
    );
  });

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
