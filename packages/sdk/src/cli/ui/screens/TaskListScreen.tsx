/** @jsxImportSource react */
import type { Atom } from "@effect-atom/atom-react";
import type { TaskView } from "#cli/ui/types";
import { useAtomValue } from "@effect-atom/atom-react";
import { Box, Text } from "ink";
import { TaskRow } from "./parts";

export interface TaskListState {
  readonly title: string;
  readonly tasks: ReadonlyArray<TaskView>;
}

export const TaskList = ({ title, tasks }: TaskListState) => (
  <Box flexDirection="column">
    <Text bold>{title}</Text>
    {tasks.map((task) => (
      <Box key={task.id} paddingLeft={1}>
        <TaskRow task={task} />
      </Box>
    ))}
  </Box>
);

export const TaskListScreen = ({ atom }: { readonly atom: Atom.Atom<TaskListState> }) => (
  <TaskList {...useAtomValue(atom)} />
);
