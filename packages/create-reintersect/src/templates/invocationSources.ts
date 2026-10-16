const SHOW_CHOICE = `choice(
        { everyone: "Everyone here", me: "Only me" },
        { description: "Who sees the new task" },
      )`;

const PROMISE_TASK_OPTIONS = `{
    description: "Add a task and share it here",
    options: TaskOptions,
    config: InstallConfig,
  }`;

const EFFECT_TASK_OPTIONS = `{
    description: "Add a task and share it here",
    options: Schema.Struct({
      title: Schema.String.annotations({ description: "What needs doing" }),
      assignee: Schema.optional(member({ description: "Who picks it up" })),
      show: Schema.optional(${SHOW_CHOICE}),
    }),
    config: InstallConfig,
  }`;

const TASK_ANSWER = `{
      visibility: options.show === "me" ? "private" : "public",
      content: (
        <Paragraph>
          Added <Bold>{task.title}</Bold> to {config.project}.
        </Paragraph>
      ),
      block: TaskBlock.insert(
        options.assignee === undefined ? props : { ...props, assignee: options.assignee.name },
      ),
    }`;

const FILED_TITLE = `const filedTitle = (context: MessageActionContextData<"conversation">) => {
  switch (context.level) {
    case "conversation":
      return context.conversation?.agreed ?? context.conversation?.title ?? context.message.text;
    case "thread":
      return context.thread[0]?.text ?? context.message.text;
    case "message":
      return context.message.text;
  }
};`;

const FILE_AS_TASK_OPTIONS = `{ label: "File as a task", icon: "list-todo", context: "conversation" }`;

const FILED_CONTENT = `(
          <Paragraph>
            Filed <Bold>{task.title}</Bold> as {task.id}.
          </Paragraph>
        )`;

export const PROMISE_TASK_COMMAND = `import { defineCommand } from "@reintersect/sdk/app";
import { Bold, Paragraph } from "@reintersect/sdk/components";
import { InstallConfig, TaskOptions } from "./schemas";
import { TaskBlock } from "./taskBlock";
import { addTask } from "./tasks";

export const TaskCommand = defineCommand(
  "task",
  ${PROMISE_TASK_OPTIONS},
  async ({ config, options }) => {
    const task = await addTask(options.title, options.assignee?.name);
    const props = { id: task.id, title: task.title };

    return ${TASK_ANSWER};
  },
);
`;

export const PROMISE_FILE_AS_TASK = `import { defineMessageAction, type MessageActionContextData } from "@reintersect/sdk/app";
import { Bold, Paragraph } from "@reintersect/sdk/components";
import { addTask } from "./tasks";

${FILED_TITLE}

export const FileAsTask = defineMessageAction(
  "file-as-task",
  ${FILE_AS_TASK_OPTIONS},
  ({ context, defer }) =>
    defer(async () => {
      const task = await addTask(filedTitle(context));

      return {
        visibility: "private",
        content: ${FILED_CONTENT},
      };
    }),
);
`;

export const EFFECT_TASK_COMMAND = `import { Bold, Paragraph } from "@reintersect/sdk/components";
import { choice, defineCommand, member } from "@reintersect/sdk/effect/app";
import { Schema } from "effect";
import { InstallConfig } from "./schemas";
import { TaskBlock } from "./taskBlock";
import { Tasks } from "./tasks";

export const TaskCommand = defineCommand(
  "task",
  ${EFFECT_TASK_OPTIONS},
  function* ({ config, options }) {
    const tasks = yield* Tasks;

    const task = yield* tasks.add(options.title, options.assignee?.name);
    const props = { id: task.id, title: task.title };

    return ${TASK_ANSWER};
  },
);
`;

export const EFFECT_FILE_AS_TASK = `import { Bold, Paragraph } from "@reintersect/sdk/components";
import { defineMessageAction, type MessageActionContextData } from "@reintersect/sdk/effect/app";
import { Effect } from "effect";
import { Tasks } from "./tasks";

${FILED_TITLE}

export const FileAsTask = defineMessageAction(
  "file-as-task",
  ${FILE_AS_TASK_OPTIONS},
  function* ({ context, defer }) {
    const tasks = yield* Tasks;

    return yield* defer(
      Effect.map(tasks.add(filedTitle(context)), (task) => ({
        visibility: "private" as const,
        content: ${FILED_CONTENT},
      })),
    );
  },
);
`;

const ADA_AS_ASSIGNEE = `{ kind: "member", memberId: "member_ada", name: "Ada" }`;

const FILED_CONTEXT = `{ context: { conversation: { title: "Launch plan", agreed: "Ship the docs on Friday" } } }`;

export const PROMISE_INVOCATION_TESTS = `
describe("commands and message actions", () => {
  it("adds a task with /task and shares it as a block", async () => {
    const outcome = await testHost().runCommand("task", {
      title: "Plan the offsite",
      assignee: ${ADA_AS_ASSIGNEE},
    });

    expect(outcome).toMatchObject({
      status: "answered",
      visibility: "public",
      block: { type: "task", props: { title: "Plan the offsite", assignee: "Ada" } },
    });
    expect(JSON.stringify(outcome)).toContain("Website");
  });

  it("files the conversation's agreed statement as a task and answers later", async () => {
    const host = testHost();
    const outcome = await host.runMessageAction(
      "file-as-task",
      { text: "Let's do it" },
      ${FILED_CONTEXT},
    );

    await host.settle();

    const [response] = await host.pushesOf("invocations.respond");

    expect(outcome).toMatchObject({ status: "deferred", visibility: "private" });
    expect(response?.answer.visibility).toBe("private");
    expect(JSON.stringify(response?.answer.content)).toContain("Ship the docs on Friday");
  });
});
`;

export const EFFECT_INVOCATION_TESTS = `
describe("commands and message actions", () => {
  it.scoped("adds a task with /task and shares it as a block", () =>
    Effect.gen(function* () {
      const host = yield* testHost;

      const outcome = yield* host.runCommand("task", {
        title: "Plan the offsite",
        assignee: ${ADA_AS_ASSIGNEE},
      });

      expect(outcome).toMatchObject({
        status: "answered",
        visibility: "public",
        block: { type: "task", props: { title: "Plan the offsite", assignee: "Ada" } },
      });
      expect(JSON.stringify(outcome)).toContain("Website");
    }),
  );

  it.scoped("files the conversation's agreed statement as a task and answers later", () =>
    Effect.gen(function* () {
      const host = yield* testHost;

      const outcome = yield* host.runMessageAction(
        "file-as-task",
        { text: "Let's do it" },
        ${FILED_CONTEXT},
      );

      yield* host.settle;

      const [response] = yield* host.pushesOf("invocations.respond");

      expect(outcome).toMatchObject({ status: "deferred", visibility: "private" });
      expect(response?.answer.visibility).toBe("private");
      expect(JSON.stringify(response?.answer.content)).toContain("Ship the docs on Friday");
    }),
  );
});
`;
