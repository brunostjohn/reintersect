import type { SchemaLibrary } from "#types";
import { Match } from "effect";

export const TASKS_URL_DEFAULT = "https://tasks.example.com";

const arktypeSchemas = `import { member } from "@reintersect/sdk/app";
import { scope, type } from "arktype";

export const TaskStatus = type("'todo' | 'doing' | 'done'");

export type TaskStatus = typeof TaskStatus.infer;

export const TaskProps = type({ id: "string", title: "string", "assignee?": "string" });

export const TaskState = type({ status: TaskStatus });

export const MoveTask = type({ id: "string", status: TaskStatus });

export const InstallConfig = type({ project: "string" });

export const TaskOptions = type({
  title: type("string").describe("What needs doing"),
  "assignee?": member(type({ memberId: "string", name: "string" })).describe("Who picks it up"),
  "show?": type("'everyone'")
    .configure({ title: "Everyone here" })
    .or(type("'me'").configure({ title: "Only me" }))
    .describe("Who sees the new task"),
});

const envType = scope({}, { toJsonSchema: { fallback: (context) => context.base } }).type;

export const env = {
  TASKS_URL: envType("string.url | undefined").pipe((url) => url ?? "${TASKS_URL_DEFAULT}"),
};
`;

const zodSchemas = `import { member } from "@reintersect/sdk/app";
import { z } from "zod";

export const TaskStatus = z.enum(["todo", "doing", "done"]);

export type TaskStatus = z.infer<typeof TaskStatus>;

export const TaskProps = z.object({
  id: z.string(),
  title: z.string(),
  assignee: z.string().optional(),
});

export const TaskState = z.object({ status: TaskStatus });

export const MoveTask = z.object({ id: z.string(), status: TaskStatus });

export const InstallConfig = z.object({ project: z.string() });

export const TaskOptions = z.object({
  title: z.string().describe("What needs doing"),
  assignee: member(z.object({ memberId: z.string(), name: z.string() }))
    .optional()
    .describe("Who picks it up"),
  show: z
    .union([
      z.literal("everyone").meta({ title: "Everyone here" }),
      z.literal("me").meta({ title: "Only me" }),
    ])
    .optional()
    .describe("Who sees the new task"),
});

export const env = {
  TASKS_URL: z.url().default("${TASKS_URL_DEFAULT}"),
};
`;

const valibotSchemas = `import { memberOption } from "@reintersect/sdk/app";
import { toStandardJsonSchema } from "@valibot/to-json-schema";
import * as v from "valibot";

const TaskStatusSchema = v.picklist(["todo", "doing", "done"]);

export type TaskStatus = v.InferOutput<typeof TaskStatusSchema>;

export const TaskProps = toStandardJsonSchema(
  v.object({ id: v.string(), title: v.string(), assignee: v.optional(v.string()) }),
);

export const TaskState = toStandardJsonSchema(v.object({ status: TaskStatusSchema }));

export const MoveTask = toStandardJsonSchema(
  v.object({ id: v.string(), status: TaskStatusSchema }),
);

export const InstallConfig = toStandardJsonSchema(v.object({ project: v.string() }));

export const TaskOptions = toStandardJsonSchema(
  v.object({
    title: v.pipe(v.string(), v.description("What needs doing")),
    assignee: v.optional(
      v.pipe(
        v.object({ memberId: v.string(), name: v.string() }),
        v.description("Who picks it up"),
        v.metadata(memberOption),
      ),
    ),
    show: v.optional(
      v.pipe(
        v.union([
          v.pipe(v.literal("everyone"), v.title("Everyone here")),
          v.pipe(v.literal("me"), v.title("Only me")),
        ]),
        v.description("Who sees the new task"),
      ),
    ),
  }),
);

export const env = {
  TASKS_URL: toStandardJsonSchema(
    v.optional(v.pipe(v.string(), v.url()), "${TASKS_URL_DEFAULT}"),
  ),
};
`;

export const promiseSchemas = (schema: SchemaLibrary) =>
  Match.value(schema).pipe(
    Match.when("arktype", () => arktypeSchemas),
    Match.when("zod", () => zodSchemas),
    Match.when("valibot", () => valibotSchemas),
    Match.exhaustive,
  );

export const EFFECT_SCHEMAS = `import { Schema } from "effect";

export const TaskStatus = Schema.Literal("todo", "doing", "done");

export type TaskStatus = typeof TaskStatus.Type;

export const TaskProps = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  assignee: Schema.optional(Schema.String),
});

export const Task = Schema.Struct({ ...TaskProps.fields, status: TaskStatus });

export type Task = typeof Task.Type;

export const TaskState = Schema.Struct({ status: TaskStatus });

export const MoveTask = Schema.Struct({ id: Schema.String, status: TaskStatus });

export const InstallConfig = Schema.Struct({ project: Schema.String });

const TASKS_URL_DEFAULT = "${TASKS_URL_DEFAULT}";

const TasksUrl = Schema.transform(
  Schema.UndefinedOr(Schema.String).annotations({
    jsonSchema: { type: "string", format: "uri", default: TASKS_URL_DEFAULT },
  }),
  Schema.String,
  { strict: true, decode: (url) => url ?? TASKS_URL_DEFAULT, encode: (url) => url },
);

export const env = { TASKS_URL: TasksUrl };
`;
