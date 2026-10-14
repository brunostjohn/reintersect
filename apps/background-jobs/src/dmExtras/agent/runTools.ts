import type { ToolSet } from "ai";
import type { DirectRunScope } from "./runScope.ts";
import { Array, Option, Record } from "effect";
import { AddTodo } from "#ai/tools/addTodo";
import { CheckConnections } from "#ai/tools/checkConnections";
import { MarkTodoDone } from "#ai/tools/markTodoDone";
import { RenderAssetPage } from "#ai/tools/renderAssetPage";
import { ReportProgress } from "#ai/tools/reportProgress";
import { SetTodos } from "#ai/tools/setTodos";
import { TaskComplete } from "#ai/tools/taskComplete";
import { TaskFailed } from "#ai/tools/taskFailed";
import { UpdateTodoStatus } from "#ai/tools/updateTodoStatus";
import {
  MEMORY_EXTRAS_TOOL_NAMES,
  MEMORY_READ_TOOL_NAMES,
  READ_TOOL_NAMES,
} from "#circleAgent/toolkitTools";

export const DIRECT_RUN_TOOL_NAMES: ReadonlyArray<string> = [
  ...READ_TOOL_NAMES,
  ...MEMORY_READ_TOOL_NAMES,
  ...MEMORY_EXTRAS_TOOL_NAMES,
  RenderAssetPage.name,
  CheckConnections.name,
  ReportProgress.name,
  SetTodos.name,
  AddTodo.name,
  MarkTodoDone.name,
  UpdateTodoStatus.name,
  TaskComplete.name,
  TaskFailed.name,
];

export interface AgentChatToolsOptions<Tools extends ToolSet> {
  readonly direct: Option.Option<DirectRunScope>;
  readonly tools: Tools;
  readonly ownToolNames: ReadonlyArray<string>;
  readonly directTools: ToolSet;
  readonly directVariants: ToolSet;
}

export const directRunToolNames = (ownToolNames: ReadonlyArray<string>) => [
  ...DIRECT_RUN_TOOL_NAMES,
  ...ownToolNames,
];

export const agentChatTools = <Tools extends ToolSet>({
  direct,
  tools,
  ownToolNames,
  directTools,
  directVariants,
}: AgentChatToolsOptions<Tools>) =>
  Option.match(direct, {
    onNone: () => tools,
    onSome: () => {
      const offered = Record.filter(tools, (_, name) =>
        Array.contains(directRunToolNames(ownToolNames), name),
      );

      return {
        ...offered,
        ...Record.filter(directVariants, (_, name) => Record.has(offered, name)),
        ...directTools,
      } as Tools;
    },
  });
