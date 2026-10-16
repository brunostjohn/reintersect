import type { ProjectName } from "#types";
import { EFFECT_INVOCATION_TESTS } from "./invocationSources";
import { SAMPLE_TASKS, TASK_MARKUP, TASK_VIEW } from "./promiseSources";

export const EFFECT_TASKS = `import { Array, Effect, pipe, Ref } from "effect";
import type { Task, TaskStatus } from "./schemas";

const SAMPLE_TASKS: ReadonlyArray<Task> = ${SAMPLE_TASKS};

export class Tasks extends Effect.Service<Tasks>()("Tasks", {
  effect: Effect.gen(function* () {
    const tasks = yield* Ref.make(SAMPLE_TASKS);

    return {
      find: (id: string) =>
        Effect.map(Ref.get(tasks), Array.findFirst((task) => task.id === id)),
      search: (query: string, limit: number) =>
        Effect.map(Ref.get(tasks), (all) =>
          pipe(
            all,
            Array.filter((task) => task.title.toLowerCase().includes(query.toLowerCase())),
            Array.take(limit),
          ),
        ),
      add: (title: string, assignee?: string) =>
        Ref.modify(tasks, (all): [Task, ReadonlyArray<Task>] => {
          const task: Task = {
            id: \`TASK-\${all.length + 1}\`,
            title,
            status: "todo",
            ...(assignee === undefined ? {} : { assignee }),
          };

          return [task, [...all, task]];
        }),
      updateStatus: (id: string, status: TaskStatus) =>
        Ref.update(
          tasks,
          Array.map((task) => (task.id === id ? { ...task, status } : task)),
        ),
    };
  }),
}) {}

export const taskUrl = (baseUrl: string, id: string) => \`\${baseUrl}/tasks/\${id}\`;
`;

export const EFFECT_TASK_BLOCK = `import { Actions, Block, Button, Fact, Facts, Header, Status } from "@reintersect/sdk/components";
import { defineAction, defineBlock } from "@reintersect/sdk/effect/app";
import { env, InstallConfig, MoveTask, TaskProps, TaskState, type TaskStatus } from "./schemas";
import { Tasks, taskUrl } from "./tasks";

${TASK_VIEW}

export const moveTask = defineAction(
  "move",
  { args: MoveTask, state: TaskState, description: "Move the task to another status" },
  function* ({ args }) {
    const tasks = yield* Tasks;

    yield* tasks.updateStatus(args.id, args.status);

    return {
      state: { status: args.status },
      notice: \`Moved to \${STATUS_LABELS[args.status]}\`,
    };
  },
);

export const TaskBlock = defineBlock({
  type: "task",
  title: "Task",
  description: "A task from your tracker, with its status and a button to move it along.",
  icon: "list-todo",
  insertable: true,
  props: TaskProps,
  state: TaskState,
  initialState: { status: "todo" },
  actions: { move: moveTask },
  env,
  config: InstallConfig,
}).render(${TASK_MARKUP});
`;

export const EFFECT_TASK_REFERENCE = `import { defineReference } from "@reintersect/sdk/effect/app";
import { Array, Option } from "effect";
import { env, InstallConfig } from "./schemas";
import { TaskBlock } from "./taskBlock";
import { Tasks, taskUrl } from "./tasks";

export const TaskLink = defineReference("task", {
  title: "Task",
  patterns: { task: "https://tasks.example.com/tasks/:id" },
  block: TaskBlock,
  env,
  config: InstallConfig,
  resolve: function* ({ params, config }) {
    const tasks = yield* Tasks;

    const task = yield* tasks.find(params.id);

    if (Option.isNone(task)) return { access: "notFound" };
    return {
      externalId: task.value.id,
      title: task.value.title,
      subtitle: \`\${config.project} \${task.value.id}\`,
      block: {
        props: { id: task.value.id, title: task.value.title, assignee: task.value.assignee },
        state: { status: task.value.status },
      },
    };
  },
  search: function* ({ query, limit, env: searchEnv }) {
    const tasks = yield* Tasks;

    const found = yield* tasks.search(query, limit);

    return Array.map(found, (task) => ({
      url: taskUrl(searchEnv.TASKS_URL, task.id),
      title: task.title,
      subtitle: task.id,
    }));
  },
});
`;

export interface EffectAppOptions {
  readonly name: ProjectName;
  readonly endpoint: string;
}

export const effectApp = ({
  name,
  endpoint,
}: EffectAppOptions) => `import { createReintersectApp, provide } from "@reintersect/sdk/effect/app";
import { FileAsTask } from "./fileAsTask";
import { env, InstallConfig } from "./schemas";
import { TaskBlock } from "./taskBlock";
import { TaskCommand } from "./taskCommand";
import { TaskLink } from "./taskReference";
import { Tasks } from "./tasks";

export const app = provide(
  createReintersectApp({
    name: "${name.title}",
    slug: "${name.slug}",
    description: "Tasks from your tracker, live in Reintersect.",
    hosting: "self",
    endpoint: "${endpoint}",
    env,
    installConfig: InstallConfig,
  })
    .addBlock(TaskBlock)
    .addReference(TaskLink)
    .addCommand(TaskCommand)
    .addMessageAction(FileAsTask),
  Tasks.Default,
);
`;

export const effectServer = (
  deliveryPath: string,
) => `import { HttpLayerRouter } from "@effect/platform";
import { NodeHttpServer, NodeRuntime } from "@effect/platform-node";
import { ReintersectApp } from "@reintersect/sdk/effect/app";
import { Config, Layer } from "effect";
import { createServer } from "node:http";
import { app } from "./app";

const HttpServerLive = NodeHttpServer.layerConfig(createServer, {
  port: Config.port("PORT").pipe(Config.withDefault(3000)),
});

HttpLayerRouter.serve(ReintersectApp.layer(app, { path: "${deliveryPath}" })).pipe(
  Layer.provide(HttpServerLive),
  Layer.launch,
  NodeRuntime.runMain,
);
`;

export const EFFECT_APP_TEST = `import { describe, expect, it } from "@effect/vitest";
import { makeTestHost, textOf } from "@reintersect/sdk/effect/testing";
import { Effect } from "effect";
import { app } from "./app";
import { TaskBlock } from "./taskBlock";

const testHost = makeTestHost(app, { config: { project: "Website" } });

describe("task block", () => {
  it.scoped("starts a task and shows its project", () =>
    Effect.gen(function* () {
      const host = yield* testHost;

      const block = yield* host.insert(TaskBlock, {
        id: "TASK-2",
        title: "Review the pricing page",
      });
      const result = yield* host.press(block, "Start");

      expect(textOf(block.tree)).toContain("Website");
      expect(result.state).toEqual({ status: "doing" });
      expect(textOf(result.block.tree)).toContain("Mark done");
    }),
  );
});

describe("task links", () => {
  it.scoped("resolves a task link into a task block", () =>
    Effect.gen(function* () {
      const host = yield* testHost;

      const resolved = yield* host.resolveReference("https://tasks.example.com/tasks/TASK-1");

      expect(resolved).toMatchObject({ access: "granted", title: "Write the launch announcement" });
    }),
  );

  it.scoped("reports unknown tasks as not found", () =>
    Effect.gen(function* () {
      const host = yield* testHost;

      const resolved = yield* host.resolveReference("https://tasks.example.com/tasks/TASK-404");

      expect(resolved.access).toBe("notFound");
    }),
  );

  it.scoped("finds tasks by title", () =>
    Effect.gen(function* () {
      const host = yield* testHost;

      const hits = yield* host.searchReferences("task", "pricing");

      expect(hits.map((hit) => hit.title)).toEqual(["Review the pricing page"]);
    }),
  );
});
${EFFECT_INVOCATION_TESTS}`;
