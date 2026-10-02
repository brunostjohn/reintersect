import type { ConversationTask } from "$lib/components/agents/activity/types";
import type { ViewChainPart } from "$lib/components/agents/parts/types";
import type { StepFixture } from "./harnessShowcaseFixtures";
import type { GroupedSubagent } from "./subagentGroups";
import type { HarnessBackgroundCommandStep, HarnessStepPart, HarnessSubagentStep } from "./types";
import { conversationTask } from "$lib/components/agents/activity/taskFixtures";
import { BACKGROUND_COMMAND_STEPS, SUBAGENT_STEPS } from "./harnessShowcaseFixtures";

type TaskFields = Partial<ConversationTask> & Pick<ConversationTask, "state">;

type RowFields = TaskFields & Pick<ConversationTask, "kind">;

interface TaskStepFixture {
  readonly part: HarnessStepPart;
  readonly tasks: ReadonlyArray<ConversationTask>;
}

const SECOND_MS = 1000;

const MINUTE_MS = 60 * SECOND_MS;

const NOW = Date.now();

const LIST_FILES_RESULT = `There are **7** entries in \`/reintersect/sandbox\`:

- \`package.json\`, \`pnpm-lock.yaml\` and \`README.md\`
- \`src/\` with the greeting and farewell modules
- \`spike-notes.md\` from the first turn

Nothing else is checked in yet.`;

const rowFor = (part: HarnessStepPart, fields: RowFields) =>
  conversationTask({
    id: `task-${part.toolCallId}`,
    toolCallId: part.toolCallId,
    description: "",
    startedAt: NOW - 3 * MINUTE_MS,
    updatedAt: NOW - 2 * SECOND_MS,
    ...fields,
  });

const withTask = <Step extends HarnessSubagentStep | HarnessBackgroundCommandStep>(
  fixture: StepFixture<Step>,
  fields: TaskFields,
) => ({
  ...fixture,
  tasks: [
    rowFor(fixture.part, {
      kind: fixture.step.kind === "subagent" ? "Subagent" : "BackgroundCommand",
      ...fields,
    }),
  ],
});

const settledAt = (durationMs: number) => ({
  startedAt: NOW - 4 * MINUTE_MS,
  finishedAt: NOW - 4 * MINUTE_MS + durationMs,
  updatedAt: NOW - 4 * MINUTE_MS + durationMs,
});

export const SUBAGENT_TASK_STEPS = {
  running: withTask(SUBAGENT_STEPS.running, {
    state: "Running",
    startedAt: NOW - 42 * SECOND_MS,
    activity: "Reading CommandGroupActivity.svelte to see how a group delegates",
  }),
  stillRunning: withTask(SUBAGENT_STEPS.background, {
    state: "Running",
    startedAt: NOW - 7 * MINUTE_MS,
    updatedAt: NOW - 6 * MINUTE_MS + 18 * SECOND_MS,
    activity: "Counting the entries in /reintersect/sandbox",
  }),
  completed: withTask(SUBAGENT_STEPS.background, {
    state: "Completed",
    summary: LIST_FILES_RESULT,
    ...settledAt(84 * SECOND_MS),
  }),
  failed: withTask(SUBAGENT_STEPS.background, {
    state: "Failed",
    summary: "The model returned an overloaded error, so the subagent stopped.",
    ...settledAt(12 * SECOND_MS),
  }),
  cancelled: withTask(SUBAGENT_STEPS.background, {
    state: "Cancelled",
    ...settledAt(31 * SECOND_MS),
  }),
  lost: withTask(SUBAGENT_STEPS.background, { state: "Lost", ...settledAt(40 * MINUTE_MS) }),
};

export const BACKGROUND_COMMAND_TASK_STEPS = {
  running: withTask(BACKGROUND_COMMAND_STEPS.running, {
    state: "Running",
    startedAt: NOW - 134 * SECOND_MS,
    activity: "➜  Local:   http://localhost:5173/",
  }),
  stillRunning: withTask(BACKGROUND_COMMAND_STEPS.settled, {
    state: "Running",
    startedAt: NOW - 5 * MINUTE_MS,
    updatedAt: NOW - 4 * MINUTE_MS - 20 * SECOND_MS,
    activity: "tick 8",
  }),
  completed: withTask(BACKGROUND_COMMAND_STEPS.settled, {
    state: "Completed",
    ...settledAt(40 * SECOND_MS),
  }),
  failed: withTask(BACKGROUND_COMMAND_STEPS.settled, {
    state: "Failed",
    summary: "Exit code 127: sleep: command not found",
    ...settledAt(2 * SECOND_MS),
  }),
  cancelled: withTask(BACKGROUND_COMMAND_STEPS.settled, {
    state: "Cancelled",
    ...settledAt(17 * SECOND_MS),
  }),
  lost: withTask(BACKGROUND_COMMAND_STEPS.settled, { state: "Lost", ...settledAt(9 * MINUTE_MS) }),
};

const GROUP_DESCRIPTIONS = [
  "Map the command rows",
  "Find every queue row",
  "Read the panel tab kinds",
  "Check the terminal surface",
  "List the chain group kinds",
  "Audit the working lines",
  "Trace the run card summary",
  "Collect the copy keys",
  "Find the reduced motion rules",
  "Measure the chain row heights",
  "Read the task routes",
  "Check the Zero task query",
];

const GROUP_ACTIVITIES = [
  "Reading CommandActivity.svelte",
  "Searching queue/ for QueueTodoRow",
  "Reading panel/tabKinds.ts",
  "Reading TerminalOutput.svelte",
];

interface GroupFixture {
  readonly parts: ReadonlyArray<GroupedSubagent>;
  readonly tasks: ReadonlyArray<ConversationTask>;
}

interface GroupRowOptions {
  readonly part: HarnessStepPart;
  readonly index: number;
  readonly state: ConversationTask["state"];
}

type GroupState = ConversationTask["state"] | "noRow";

const groupStep = (index: number): HarnessSubagentStep => {
  const description = GROUP_DESCRIPTIONS[index % GROUP_DESCRIPTIONS.length] ?? "";

  return {
    kind: "subagent",
    description,
    subagentType: "Explore",
    prompt: `${description}. Report file paths only.`,
    background: true,
  };
};

const groupRow = ({ part, index, state }: GroupRowOptions) => {
  const running = state === "Running";

  return rowFor(part, {
    kind: "Subagent",
    state,
    startedAt: NOW - (index + 1) * 23 * SECOND_MS,
    activity: running ? (GROUP_ACTIVITIES[index % GROUP_ACTIVITIES.length] ?? null) : null,
    finishedAt: running ? null : NOW - index * 4 * SECOND_MS,
  });
};

const groupOf = (states: ReadonlyArray<GroupState>): GroupFixture => {
  const entries = states.map((state, index) => {
    const step = groupStep(index);
    const part: HarnessStepPart = {
      type: "harness-step",
      toolCallId: `toolu_group_${index}`,
      toolName: "Agent",
      state: "output-available",
      step,
    };

    return {
      grouped: { part, step, partIndex: index },
      tasks: state === "noRow" ? [] : [groupRow({ part, index, state })],
    };
  });

  return {
    parts: entries.map(({ grouped }) => grouped),
    tasks: entries.flatMap(({ tasks }) => tasks),
  };
};

const repeat = (count: number, state: GroupState) => Array.from({ length: count }, () => state);

const PLANNING = {
  type: "reasoning",
  state: "done",
  text: "**Splitting the audit**\n\nThree areas can be read in parallel, so each gets its own subagent while the dev server starts.",
} as ViewChainPart;

const REVIEWING = {
  type: "reasoning",
  state: "done",
  text: "**Reading what came back**",
} as ViewChainPart;

const turnOf = (group: GroupFixture, command: TaskStepFixture) => ({
  parts: [PLANNING, ...group.parts.map(({ part }): ViewChainPart => part), command.part, REVIEWING],
  tasks: [...group.tasks, ...command.tasks],
});

export const SUBAGENT_TURNS = {
  live: turnOf(groupOf(["Running", "Running", "Completed"]), BACKGROUND_COMMAND_TASK_STEPS.running),
  settled: turnOf(
    groupOf(["Completed", "Completed", "Completed"]),
    BACKGROUND_COMMAND_TASK_STEPS.completed,
  ),
};

export const SUBAGENT_GROUPS = {
  two: groupOf(["Completed", "Completed"]),
  twelve: groupOf([...repeat(9, "Running"), ...repeat(3, "Completed")]),
  mixed: groupOf(["Completed", "Running", "Failed", "Lost", "Cancelled"]),
  stillRunning: groupOf(["Running", "Running", "Completed"]),
  withoutRows: groupOf(repeat(3, "noRow")),
};
