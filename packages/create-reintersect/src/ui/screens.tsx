import type { TaskView } from "@reintersect/sdk/internal/cli-kit";
import type { NextSteps } from "#types";
import { TaskRow, usePalette } from "@reintersect/sdk/internal/cli-kit";
import { Box, Text } from "ink";

export const Intro = ({ version }: { readonly version: string }) => {
  const { accent } = usePalette();

  return (
    <Box gap={1} marginBottom={1}>
      <Text bold color={accent}>
        create-reintersect
      </Text>
      <Text dimColor>{version}</Text>
    </Box>
  );
};

export const TaskList = ({ tasks }: { readonly tasks: ReadonlyArray<TaskView> }) => (
  <Box flexDirection="column" marginTop={1}>
    {tasks.map((task) => (
      <TaskRow key={task.id} task={task} />
    ))}
  </Box>
);

export const NextStepsView = ({ directory, commands, notes }: NextSteps) => {
  const { accent } = usePalette();

  return (
    <Box flexDirection="column" marginTop={1}>
      <Text>
        Your app is ready in <Text bold>{directory}</Text>. Next:
      </Text>
      <Box flexDirection="column" paddingLeft={2} marginY={1}>
        {commands.map((command) => (
          <Text key={command} color={accent}>
            {command}
          </Text>
        ))}
      </Box>
      {notes.map((note) => (
        <Box key={note} gap={1}>
          <Text dimColor>›</Text>
          <Text dimColor>{note}</Text>
        </Box>
      ))}
    </Box>
  );
};
