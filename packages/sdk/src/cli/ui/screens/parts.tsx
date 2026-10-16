/** @jsxImportSource react */
import type { Palette } from "#cli/ui/palette";
import type { ReportField, TaskState, TaskView, Tone } from "#cli/ui/types";
import { Spinner } from "@inkjs/ui";
import { Box, Text } from "ink";
import { usePalette } from "#cli/ui/palette";

const TONE_ICONS = {
  info: "›",
  success: "✔",
  warning: "!",
  error: "✖",
} as const satisfies Record<Tone, string>;

const toneColor = (palette: Palette, tone: Tone) =>
  ({
    info: palette.accent,
    success: palette.success,
    warning: palette.warning,
    error: palette.danger,
  })[tone];

const TASK_ICONS = {
  pending: "○",
  done: "✔",
  skipped: "-",
  failed: "✖",
} as const satisfies Record<Exclude<TaskState, "running">, string>;

const taskColor = (palette: Palette, state: TaskState) =>
  ({
    pending: undefined,
    running: palette.accent,
    done: palette.success,
    skipped: undefined,
    failed: palette.danger,
  })[state];

export const Message = ({ text, tone }: { readonly text: string; readonly tone: Tone }) => {
  const palette = usePalette();

  return (
    <Box gap={1}>
      <Text color={toneColor(palette, tone)}>{TONE_ICONS[tone]}</Text>
      <Text>{text}</Text>
    </Box>
  );
};

const TaskIcon = ({ state }: { readonly state: TaskState }) => {
  const palette = usePalette();

  return state === "running" ? (
    <Spinner />
  ) : (
    <Text color={taskColor(palette, state)} dimColor={state === "pending" || state === "skipped"}>
      {TASK_ICONS[state]}
    </Text>
  );
};

const taskLabel = ({ state, label, running, done }: TaskView) => {
  if (state === "running") return `${running}…`;

  return state === "done" ? done : label;
};

export const TaskRow = ({ task }: { readonly task: TaskView }) => (
  <Box gap={1}>
    <TaskIcon state={task.state} />
    <Text dimColor={task.state === "pending" || task.state === "skipped"}>{taskLabel(task)}</Text>
    {task.detail === undefined ? null : <Text dimColor>{task.detail}</Text>}
  </Box>
);

export const Fields = ({ fields }: { readonly fields: ReadonlyArray<ReportField> }) => {
  const width = Math.max(0, ...fields.map(({ label }) => label.length));

  return (
    <Box flexDirection="column">
      {fields.map(({ label, value }) => (
        <Box key={label} gap={2}>
          <Text dimColor>{label.padEnd(width)}</Text>
          <Text>{value}</Text>
        </Box>
      ))}
    </Box>
  );
};

export const Notes = ({ notes }: { readonly notes: ReadonlyArray<string> }) => (
  <Box flexDirection="column">
    {notes.map((note) => (
      <Box key={note} gap={1}>
        <Text dimColor>›</Text>
        <Text>{note}</Text>
      </Box>
    ))}
  </Box>
);
