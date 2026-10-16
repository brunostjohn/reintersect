import type { ProjectName } from "#types";
import { PROMISE_INVOCATION_TESTS } from "./invocationSources";

export const SAMPLE_TASKS = `[
  { id: "TASK-1", title: "Write the launch announcement", status: "doing", assignee: "Ada" },
  { id: "TASK-2", title: "Review the pricing page", status: "todo" },
  { id: "TASK-3", title: "Ship the onboarding checklist", status: "done", assignee: "Grace" },
]`;

export const PROMISE_TASKS = `import type { TaskStatus } from "./schemas";

export interface Task {
  readonly id: string;
  readonly title: string;
  readonly status: TaskStatus;
  readonly assignee?: string;
}

const SAMPLE_TASKS: ReadonlyArray<Task> = ${SAMPLE_TASKS};

const tasks = new Map(SAMPLE_TASKS.map((task) => [task.id, task]));

export const findTask = (id: string) => tasks.get(id);

export const searchTasks = (query: string, limit: number) => {
  const needle = query.toLowerCase();

  return [...tasks.values()]
    .filter((task) => task.title.toLowerCase().includes(needle))
    .slice(0, limit);
};

export const addTask = async (title: string, assignee?: string) => {
  const task: Task = {
    id: \`TASK-\${tasks.size + 1}\`,
    title,
    status: "todo",
    ...(assignee === undefined ? {} : { assignee }),
  };

  tasks.set(task.id, task);
  return task;
};

export const updateTaskStatus = async (id: string, status: TaskStatus) => {
  const task = tasks.get(id);

  if (task !== undefined) tasks.set(id, { ...task, status });
};

export const taskUrl = (baseUrl: string, id: string) => \`\${baseUrl}/tasks/\${id}\`;
`;

export const TASK_VIEW = `const STATUS_LABELS = {
  todo: "To do",
  doing: "In progress",
  done: "Done",
} as const satisfies Record<TaskStatus, string>;

const STATUS_STATES = {
  todo: "neutral",
  doing: "running",
  done: "success",
} as const satisfies Record<TaskStatus, string>;

const NEXT_MOVES = {
  todo: { status: "doing", label: "Start" },
  doing: { status: "done", label: "Mark done" },
  done: { status: "todo", label: "Reopen" },
} as const satisfies Record<TaskStatus, { status: TaskStatus; label: string }>;`;

export const TASK_MARKUP = `(props, { actions, config, env: blockEnv, state }) => {
  const next = NEXT_MOVES[state.status];

  return (
    <Block summary={\`\${props.id} \${props.title}: \${STATUS_LABELS[state.status]}\`}>
      <Header
        href={taskUrl(blockEnv.TASKS_URL, props.id)}
        trailing={<Status state={STATUS_STATES[state.status]} label={STATUS_LABELS[state.status]} />}
      >
        {props.title}
      </Header>
      <Facts>
        <Fact label="Project">{config.project}</Fact>
        <Fact label="Assignee">{props.assignee ?? "Unassigned"}</Fact>
      </Facts>
      <Actions>
        <Button
          label={next.label}
          action={actions.move.with({ id: props.id, status: next.status })}
        />
      </Actions>
    </Block>
  );
}`;

export const PROMISE_TASK_BLOCK = `import { defineAction, defineBlock } from "@reintersect/sdk/app";
import { Actions, Block, Button, Fact, Facts, Header, Status } from "@reintersect/sdk/components";
import { env, InstallConfig, MoveTask, TaskProps, TaskState, type TaskStatus } from "./schemas";
import { taskUrl, updateTaskStatus } from "./tasks";

${TASK_VIEW}

export const moveTask = defineAction(
  "move",
  { args: MoveTask, state: TaskState, description: "Move the task to another status" },
  async ({ args }) => {
    await updateTaskStatus(args.id, args.status);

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

export const PROMISE_TASK_REFERENCE = `import { defineReference } from "@reintersect/sdk/app";
import { env, InstallConfig } from "./schemas";
import { TaskBlock } from "./taskBlock";
import { findTask, searchTasks, taskUrl } from "./tasks";

export const TaskLink = defineReference("task", {
  title: "Task",
  patterns: { task: "https://tasks.example.com/tasks/:id" },
  block: TaskBlock,
  env,
  config: InstallConfig,
  resolve: ({ params, config }) => {
    const task = findTask(params.id);

    if (task === undefined) return { access: "notFound" };
    return {
      externalId: task.id,
      title: task.title,
      subtitle: \`\${config.project} \${task.id}\`,
      block: {
        props: { id: task.id, title: task.title, assignee: task.assignee },
        state: { status: task.status },
      },
    };
  },
  search: ({ query, limit, env: searchEnv }) =>
    searchTasks(query, limit).map((task) => ({
      url: taskUrl(searchEnv.TASKS_URL, task.id),
      title: task.title,
      subtitle: task.id,
    })),
});
`;

export interface PromiseAppOptions {
  readonly name: ProjectName;
  readonly endpoint?: string;
}

const hostingLines = (endpoint: string | undefined) =>
  endpoint === undefined ? "" : `  hosting: "self",\n  endpoint: "${endpoint}",\n`;

export const promiseApp = ({
  name,
  endpoint,
}: PromiseAppOptions) => `import { createReintersectApp } from "@reintersect/sdk/app";
import { FileAsTask } from "./fileAsTask";
import { env, InstallConfig } from "./schemas";
import { TaskBlock } from "./taskBlock";
import { TaskCommand } from "./taskCommand";
import { TaskLink } from "./taskReference";

export const app = createReintersectApp({
  name: "${name.title}",
  slug: "${name.slug}",
  description: "Tasks from your tracker, live in Reintersect.",
${hostingLines(endpoint)}  env,
  installConfig: InstallConfig,
})
  .addBlock(TaskBlock)
  .addReference(TaskLink)
  .addCommand(TaskCommand)
  .addMessageAction(FileAsTask);
`;

export const PROMISE_APP_TEST = `import { createTestHost, textOf } from "@reintersect/sdk/testing";
import { describe, expect, it } from "vitest";
import { app } from "./app";
import { TaskBlock } from "./taskBlock";

const testHost = () => createTestHost(app, { config: { project: "Website" } });

describe("task block", () => {
  it("starts a task and shows its project", async () => {
    const host = testHost();
    const block = await host.insert(TaskBlock, { id: "TASK-2", title: "Review the pricing page" });

    expect(textOf(block.tree)).toContain("Website");

    const result = await host.press(block, "Start");

    expect(result.state).toEqual({ status: "doing" });
    expect(textOf(result.block.tree)).toContain("Mark done");
  });
});

describe("task links", () => {
  it("resolves a task link into a task block", async () => {
    const resolved = await testHost().resolveReference("https://tasks.example.com/tasks/TASK-1");

    expect(resolved).toMatchObject({ access: "granted", title: "Write the launch announcement" });
  });

  it("reports unknown tasks as not found", async () => {
    const resolved = await testHost().resolveReference("https://tasks.example.com/tasks/TASK-404");

    expect(resolved.access).toBe("notFound");
  });

  it("finds tasks by title", async () => {
    const hits = await testHost().searchReferences("task", "pricing");

    expect(hits.map((hit) => hit.title)).toEqual(["Review the pricing page"]);
  });
});
${PROMISE_INVOCATION_TESTS}`;
