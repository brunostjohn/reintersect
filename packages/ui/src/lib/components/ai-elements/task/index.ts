import Task from "#lib/components/ai-elements/task/Task.svelte";
import TaskContent from "#lib/components/ai-elements/task/TaskContent.svelte";
import TaskItem from "#lib/components/ai-elements/task/TaskItem.svelte";
import TaskItemFile from "#lib/components/ai-elements/task/TaskItemFile.svelte";
import TaskTrigger from "#lib/components/ai-elements/task/TaskTrigger.svelte";

export {
  Task,
  TaskContent,
  TaskItem,
  TaskItemFile,
  TaskTrigger,
  //
  Task as Root,
  TaskTrigger as Trigger,
  TaskContent as Content,
  TaskItem as Item,
  TaskItemFile as ItemFile,
};

export type { TaskProps } from "#lib/components/ai-elements/task/Task.svelte";
export type { TaskContentProps } from "#lib/components/ai-elements/task/TaskContent.svelte";
export type { TaskItemProps } from "#lib/components/ai-elements/task/TaskItem.svelte";
export type { TaskItemFileProps } from "#lib/components/ai-elements/task/TaskItemFile.svelte";
export type { TaskTriggerProps } from "#lib/components/ai-elements/task/TaskTrigger.svelte";
