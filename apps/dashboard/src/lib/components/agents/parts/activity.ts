import type { PartByType } from "$lib/components/agents/parts/types";
import type { CodingLabelSegment } from "./codingLabels";
import { m } from "@reintersect/copy/messages";
import { midSentence } from "@reintersect/database/agentTranscript";
import { Array, Option, Predicate, pipe } from "effect";
import { toolSearchViewOf } from "./searchConnectorTools";
import { lowerFirst, ongoingLabel, settledLabel } from "./sentence";

export type PartActivityIcon =
  | { type: "alert" }
  | { type: "approval" }
  | { type: "ban" }
  | { type: "brain" }
  | { type: "bookOpen" }
  | { type: "bot" }
  | { type: "camera" }
  | { type: "check" }
  | { type: "clock" }
  | { type: "connection" }
  | {
      type: "connector";
      name: string;
      appId?: string | undefined;
      iconAssetId?: string | null | undefined;
    }
  | { type: "dot" }
  | { type: "eye" }
  | { type: "file" }
  | { type: "folderOpen" }
  | { type: "folderSearch" }
  | { type: "github" }
  | { type: "git" }
  | { type: "globe" }
  | { type: "listTodo" }
  | { type: "plan" }
  | { type: "pullRequest" }
  | { type: "pencil" }
  | { type: "pointer" }
  | { type: "questions" }
  | { type: "search" }
  | { type: "skill" }
  | { type: "smile" }
  | { type: "terminal" }
  | { type: "toolkit"; name: string; toolkitSlug?: string }
  | { type: "tools" }
  | { type: "upload" }
  | { type: "workbench" };

export const ALERT_ICON = { type: "alert" } as const;
export const APPROVAL_ICON = { type: "approval" } as const;
export const BAN_ICON = { type: "ban" } as const;
export const CLOCK_ICON = { type: "clock" } as const;

export interface PartActivity {
  icon: PartActivityIcon;
  label: string;
  labelParts?: ReadonlyArray<CodingLabelSegment>;
  labelShortcodes?: boolean;
  title?: string;
}

export type {
  PresentedToolProvider,
  ToolMetadataEntry,
  ToolProvider,
  ToolUsage,
} from "./multiExecuteActivity";
export {
  formatNameList,
  formatProviderNames,
  getMultiExecuteActivity,
  getMultiExecuteToolSlugs,
  getToolProviders,
  getToolUsage,
  getWebSearchActivity,
  presentToolProvider,
  providerIconOf,
} from "./multiExecuteActivity";
export {
  getReasoningActivity,
  getReasoningDetail,
  getReasoningHeading,
  splitReasoningSentences,
  startsWithReasoningHeading,
} from "./reasoningActivity";

export type TodoToolPart = PartByType<"tool-SetTodos"> | PartByType<"tool-TodoWrite">;

interface TodoToolItem {
  readonly id?: string;
  readonly status?: "pending" | "in_progress" | "completed";
  readonly title?: string;
  readonly content?: string;
  readonly activeForm?: string;
}

const todoLabelOf = (todo: TodoToolItem, ongoing: boolean) =>
  (ongoing ? (todo.activeForm ?? todo.title ?? todo.content) : (todo.title ?? todo.content)) ?? "";

export const getTodoActivity = (part: TodoToolPart): PartActivity => {
  const icon = { type: "listTodo" as const };
  const streamedTodos: ReadonlyArray<TodoToolItem | undefined> = part.input?.todos ?? [];
  const todos = streamedTodos.filter((todo): todo is TodoToolItem => todo !== undefined);
  const completed = todos.filter(({ status }) => status === "completed").length;

  if (part.state === "output-error") {
    return {
      icon: ALERT_ICON,
      label: settledLabel(m.agents_activity_todo_couldnt_update_todos()),
    };
  }

  if (part.state === "input-streaming" || part.state === "input-available") {
    const active = todos.find(({ status }) => status === "in_progress");
    const subject = active === undefined ? "" : todoLabelOf(active, true);

    return { icon, label: ongoingLabel(subject || m.agents_activity_todo_updating_todos()) };
  }

  if (part.input?.todos === undefined || streamedTodos.some((todo) => todo?.status === undefined)) {
    return { icon, label: settledLabel(m.agents_activity_todo_updated_list()) };
  }

  return {
    icon,
    label: settledLabel(
      todos.length === 0
        ? m.agents_activity_todo_cleared_todos()
        : m.agents_activity_todo_updated_todos({ completed, total: todos.length }),
    ),
  };
};

type TodoToolOutput = PartByType<"tool-MarkTodoDone">["output"];

const todoProgressOf = (output: TodoToolOutput) => {
  const todos = Array.filter(output?.todos ?? [], Predicate.isNotUndefined);
  const completed = todos.filter(({ status }) => status === "completed").length;

  if (output?.todos?.some((todo) => todo?.status === undefined)) return "";

  return todos.length === 0
    ? ""
    : ` ${m.agents_activity_todo_progress({ completed, total: todos.length })}`;
};

const todoSubject = (title: string | undefined) =>
  title === undefined
    ? m.agents_activity_todo_subject_untitled()
    : m.agents_activity_todo_subject_titled({ title });

export const getAddTodoActivity = (part: PartByType<"tool-AddTodo">): PartActivity => {
  const icon = { type: "listTodo" as const };

  if (part.state === "output-error") {
    return { icon: ALERT_ICON, label: settledLabel(m.agents_activity_todo_couldnt_add_todo()) };
  }

  const title = part.input?.title;

  if (part.state === "input-streaming" || part.state === "input-available") {
    return {
      icon,
      label: ongoingLabel(
        title ? m.agents_activity_todo_adding_titled({ title }) : m.agents_activity_todo_adding(),
      ),
    };
  }

  return {
    icon,
    label: settledLabel(
      title ? m.agents_activity_todo_added_titled({ title }) : m.agents_activity_todo_added(),
    ),
  };
};

export const getMarkTodoDoneActivity = (part: PartByType<"tool-MarkTodoDone">): PartActivity => {
  const icon = { type: "listTodo" as const };

  if (part.state === "output-error") {
    return { icon: ALERT_ICON, label: settledLabel(m.agents_activity_todo_couldnt_update_todo()) };
  }

  if (part.state === "input-streaming" || part.state === "input-available") {
    return { icon, label: ongoingLabel(m.agents_activity_todo_checking_off()) };
  }

  const { output } = part;
  const doneTitle = output?.todos?.find(
    (todo) => todo?.id !== undefined && todo.id === part.input?.id,
  )?.title;

  return {
    icon,
    label: settledLabel(
      `${m.agents_activity_todo_marked_done({ subject: todoSubject(doneTitle) })}${todoProgressOf(output)}`,
    ),
  };
};

const TODO_STATUS_COPY = {
  pending: m.agents_activity_todo_reopened,
  in_progress: m.agents_activity_todo_started,
  completed: m.agents_activity_todo_completed,
} as const;

export const getUpdateTodoStatusActivity = (
  part: PartByType<"tool-UpdateTodoStatus">,
): PartActivity => {
  const icon = { type: "listTodo" as const };

  if (part.state === "output-error") {
    return { icon: ALERT_ICON, label: settledLabel(m.agents_activity_todo_couldnt_update_todo()) };
  }

  if (part.state === "input-streaming" || part.state === "input-available") {
    return { icon, label: ongoingLabel(m.agents_activity_todo_updating_todo()) };
  }

  const { output } = part;
  const title = output?.todos?.find(
    (todo) => todo?.id !== undefined && todo.id === part.input?.id,
  )?.title;
  const status = part.input?.status;
  const describe = status === undefined ? m.agents_activity_todo_updated : TODO_STATUS_COPY[status];

  return {
    icon,
    label: settledLabel(`${describe({ subject: todoSubject(title) })}${todoProgressOf(output)}`),
  };
};

const getToolSearchTerminalActivity = (state: string): PartActivity | undefined => {
  if (state === "output-error") {
    return { icon: ALERT_ICON, label: m.agents_activity_tool_search_failed() };
  }

  if (state === "output-denied") {
    return { icon: BAN_ICON, label: m.agents_activity_tool_search_declined() };
  }
};

type SearchToolsPart = PartByType<"tool-SearchConnectorTools">;

type SearchQueries = NonNullable<SearchToolsPart["input"]>["queries"];

const getSearchSubject = (queries: SearchQueries, output: unknown) => {
  if (queries === undefined || queries.length === 0) return m.agents_activity_tool_search_tools();
  if (queries.length > 1)
    return m.agents_activity_tool_search_counted_tools({ count: queries.length });

  const useCase = queries[0]?.use_case?.trim();
  const toolkits = pipe(
    toolSearchViewOf(output),
    Option.flatMap(({ queries: found }) => Array.head(found)),
    Option.match({ onNone: (): ReadonlyArray<string> => [], onSome: (found) => found.toolkits }),
  );

  return useCase
    ? m.agents_activity_tool_search_tool_that_can({ useCase: midSentence(useCase, toolkits) })
    : m.agents_activity_tool_search_a_tool();
};

export const getSearchToolsActivity = (part: SearchToolsPart): PartActivity => {
  const terminalActivity = getToolSearchTerminalActivity(part.state);

  if (terminalActivity) return terminalActivity;

  const icon = { type: "search" } as const;
  const subject = getSearchSubject(
    part.state === "input-streaming" ? undefined : part.input?.queries,
    part.state === "output-available" ? part.output : undefined,
  );

  if (part.state !== "output-available") {
    return { icon, label: ongoingLabel(m.agents_activity_tool_search_searching({ subject })) };
  }

  return { icon, label: settledLabel(m.agents_activity_tool_search_searched({ subject })) };
};

export const getWorkbenchActivity = (part: PartByType<"tool-ConnectorWorkbench">): PartActivity => {
  const icon = { type: "workbench" } as const;

  if (part.state === "output-error") {
    return { icon: ALERT_ICON, label: m.agents_activity_workbench_failed() };
  }
  if (part.state === "output-denied") {
    return { icon: BAN_ICON, label: m.agents_activity_workbench_declined() };
  }

  const thought = part.state === "input-streaming" ? undefined : part.input?.thought?.trim();

  if (part.state !== "output-available") {
    if (!thought) return { icon, label: ongoingLabel(m.agents_activity_workbench_using()) };

    return {
      icon,
      label: ongoingLabel(m.agents_activity_workbench_using_to({ thought: lowerFirst(thought) })),
    };
  }

  if (!thought) return { icon, label: m.agents_activity_workbench_used() };

  return {
    icon,
    label: settledLabel(m.agents_activity_workbench_used_to({ thought: lowerFirst(thought) })),
  };
};

export const getMultiChoiceActivity = (part: PartByType<"tool-multiChoice">): PartActivity => {
  const questions = part.input?.questions;
  const countKnown = questions?.every((question) => question !== undefined) ?? false;
  const count = questions?.length ?? 0;

  switch (part.state) {
    case "input-streaming":
      return {
        icon: { type: "questions" },
        label: ongoingLabel(m.agents_activity_questions_asking()),
      };
    case "input-available":
      return {
        icon: { type: "questions" },
        label: ongoingLabel(m.agents_activity_questions_asking_counted({ count })),
      };
    case "output-available":
      return {
        icon: { type: "questions" },
        label: countKnown
          ? m.agents_activity_questions_asked({ count })
          : m.agents_activity_questions_asked_uncounted(),
      };
    case "output-error":
      return { icon: ALERT_ICON, label: m.agents_activity_questions_failed() };
    case "output-denied":
      return { icon: BAN_ICON, label: m.agents_activity_questions_declined() };
    case "approval-requested":
    case "approval-responded":
      return {
        icon: { type: "questions" },
        label: ongoingLabel(m.agents_activity_questions_asking_counted({ count })),
      };
  }
};
