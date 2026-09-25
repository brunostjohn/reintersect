import type { PartByType } from "$lib/components/agents/parts/types";
import type { CodingLabelSegment } from "./codingLabels";
import { presentToolkit } from "$lib/components/connections/providerPresentation";
import { lowerFirst, ongoingLabel, settledLabel } from "./sentence";

export type PartActivityIcon =
  | { type: "alert" }
  | { type: "ban" }
  | { type: "brain" }
  | { type: "bookOpen" }
  | { type: "camera" }
  | { type: "check" }
  | { type: "connection" }
  | { type: "dot" }
  | { type: "file" }
  | { type: "folderOpen" }
  | { type: "folderSearch" }
  | { type: "github" }
  | { type: "git" }
  | { type: "globe" }
  | { type: "listTodo" }
  | { type: "pullRequest" }
  | { type: "pencil" }
  | { type: "pointer" }
  | { type: "questions" }
  | { type: "search" }
  | { type: "smile" }
  | { type: "terminal" }
  | { type: "toolkit"; name: string; toolkitSlug?: string }
  | { type: "tools" }
  | { type: "upload" }
  | { type: "workbench" };

export const ALERT_ICON = { type: "alert" } as const;
export const BAN_ICON = { type: "ban" } as const;

export interface PartActivity {
  icon: PartActivityIcon;
  label: string;
  labelParts?: ReadonlyArray<CodingLabelSegment>;
  labelShortcodes?: boolean;
}

interface ToolkitMetadata {
  slug: string;
  name: string;
}

export type {
  MultiExecuteRow,
  PresentedToolProvider,
  ToolMetadataEntry,
  ToolProvider,
  ToolUsage,
} from "./multiExecuteActivity";
export {
  formatNameList,
  formatProviderNames,
  getConnectedAppsActivity,
  getMultiExecuteActivity,
  getMultiExecuteRows,
  getMultiExecuteToolSlugs,
  getToolProviders,
  getToolUsage,
  getWebSearchActivity,
  presentToolProvider,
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
    return { icon: ALERT_ICON, label: settledLabel("Couldn't update the todos. Try again") };
  }

  if (part.state === "input-streaming" || part.state === "input-available") {
    const active = todos.find(({ status }) => status === "in_progress");
    const subject = active === undefined ? "" : todoLabelOf(active, true);

    return { icon, label: ongoingLabel(subject || "Updating the todos") };
  }

  return {
    icon,
    label: settledLabel(
      todos.length === 0
        ? "Cleared the todos"
        : `Updated the todos. ${completed} of ${todos.length} done`,
    ),
  };
};

type TodoToolOutput = { todos?: ReadonlyArray<TodoToolItem> } | undefined;

const todoProgressOf = (output: TodoToolOutput) => {
  const todos = output?.todos ?? [];
  const completed = todos.filter(({ status }) => status === "completed").length;

  return todos.length === 0 ? "" : ` ${completed} of ${todos.length} done.`;
};

const todoSubject = (title: string | undefined) =>
  title === undefined ? "a todo" : `the todo "${title}"`;

export const getAddTodoActivity = (part: PartByType<"tool-AddTodo">): PartActivity => {
  const icon = { type: "listTodo" as const };

  if (part.state === "output-error") {
    return { icon: ALERT_ICON, label: settledLabel("Couldn't add the todo. Try again") };
  }

  const title = part.input?.title;

  if (part.state === "input-streaming" || part.state === "input-available") {
    return { icon, label: ongoingLabel(title ? `Adding a todo: ${title}` : "Adding a todo") };
  }

  return {
    icon,
    label: settledLabel(title ? `Added a todo: ${title}` : "Added a todo"),
  };
};

export const getMarkTodoDoneActivity = (part: PartByType<"tool-MarkTodoDone">): PartActivity => {
  const icon = { type: "listTodo" as const };

  if (part.state === "output-error") {
    return { icon: ALERT_ICON, label: settledLabel("Couldn't update the todo. Try again") };
  }

  if (part.state === "input-streaming" || part.state === "input-available") {
    return { icon, label: ongoingLabel("Checking off a todo") };
  }

  const output = part.output as TodoToolOutput;
  const doneTitle = output?.todos?.find((todo) => todo.id === part.input?.id)?.title;

  return {
    icon,
    label: settledLabel(`Marked ${todoSubject(doneTitle)} done.${todoProgressOf(output)}`),
  };
};

const TODO_STATUS_VERBS = {
  pending: "Reopened",
  in_progress: "Started",
  completed: "Completed",
} as const;

export const getUpdateTodoStatusActivity = (
  part: PartByType<"tool-UpdateTodoStatus">,
): PartActivity => {
  const icon = { type: "listTodo" as const };

  if (part.state === "output-error") {
    return { icon: ALERT_ICON, label: settledLabel("Couldn't update the todo. Try again") };
  }

  if (part.state === "input-streaming" || part.state === "input-available") {
    return { icon, label: ongoingLabel("Updating a todo") };
  }

  const output = part.output as TodoToolOutput;
  const title = output?.todos?.find((todo) => todo.id === part.input?.id)?.title;
  const status = part.input?.status;
  const verb = status === undefined ? "Updated" : TODO_STATUS_VERBS[status];

  return {
    icon,
    label: settledLabel(`${verb} ${todoSubject(title)}.${todoProgressOf(output)}`),
  };
};

const getToolSearchTerminalActivity = (state: string): PartActivity | undefined => {
  if (state === "output-error") {
    return { icon: ALERT_ICON, label: "Tool search failed." };
  }

  if (state === "output-denied") {
    return { icon: BAN_ICON, label: "Tool search declined." };
  }
};

type SearchQueries = NonNullable<PartByType<"tool-SearchConnectorTools">["input"]>["queries"];

const getSearchSubject = (queries: SearchQueries) => {
  if (queries === undefined || queries.length === 0) return "tools";
  if (queries.length > 1) return `${queries.length} tools`;

  const useCase = queries[0]?.use_case;

  return useCase ? `a tool that can ${useCase}` : "a tool";
};

export const getSearchToolsActivity = (
  part: PartByType<"tool-SearchConnectorTools">,
): PartActivity => {
  const terminalActivity = getToolSearchTerminalActivity(part.state);

  if (terminalActivity) return terminalActivity;

  const icon = { type: "search" } as const;
  const subject = getSearchSubject(
    part.state === "input-streaming" ? undefined : part.input?.queries,
  );

  if (part.state !== "output-available") {
    return { icon, label: ongoingLabel(`Searching for ${subject}`) };
  }

  return { icon, label: settledLabel(`Searched for ${subject}`) };
};

export const getWorkbenchActivity = (part: PartByType<"tool-ConnectorWorkbench">): PartActivity => {
  const icon = { type: "workbench" } as const;

  if (part.state === "output-error") return { icon: ALERT_ICON, label: "Workbench failed." };
  if (part.state === "output-denied") return { icon: BAN_ICON, label: "Workbench declined." };

  const thought = part.state === "input-streaming" ? undefined : part.input?.thought?.trim();

  if (part.state !== "output-available") {
    if (!thought) return { icon, label: ongoingLabel("Using workbench") };

    return {
      icon,
      label: ongoingLabel(`Using workbench to ${lowerFirst(thought)}`),
    };
  }

  if (!thought) return { icon, label: "Used workbench." };

  return { icon, label: settledLabel(`Used workbench to ${lowerFirst(thought)}`) };
};

export const getViewAssetActivity = (part: PartByType<"tool-ViewAsset">): PartActivity => {
  const icon = { type: "file" } as const;

  if (part.state === "output-error") {
    return { icon: ALERT_ICON, label: "Couldn't view the attachment." };
  }
  if (part.state === "output-denied") {
    return { icon: BAN_ICON, label: "You declined to view the attachment." };
  }
  if (part.state !== "output-available") {
    return { icon, label: ongoingLabel("Viewing an attachment") };
  }

  const fileName = part.output.fileName.trim();

  return { icon, label: settledLabel(fileName ? `Viewed ${fileName}` : "Viewed an attachment") };
};

export const getMultiChoiceActivity = (part: PartByType<"tool-multiChoice">): PartActivity => {
  const questionCount = part.input?.questions?.length ?? 0;
  const questionNoun = questionCount === 1 ? "question" : "questions";

  switch (part.state) {
    case "input-streaming":
      return { icon: { type: "questions" }, label: ongoingLabel("Asking questions") };
    case "input-available":
      return { icon: { type: "questions" }, label: ongoingLabel(`Asking ${questionNoun}`) };
    case "output-available":
      return {
        icon: { type: "questions" },
        label: `Asked ${questionCount} ${questionNoun}.`,
      };
    case "output-error":
      return { icon: ALERT_ICON, label: "Questions failed." };
    case "output-denied":
      return { icon: BAN_ICON, label: "Questions declined." };
    case "approval-requested":
    case "approval-responded":
      return { icon: { type: "questions" }, label: ongoingLabel(`Asking ${questionNoun}`) };
  }
};

export const getConnectionActivity = (
  part: PartByType<"tool-createConnection">,
  toolkit: ToolkitMetadata | undefined,
): PartActivity => {
  const inputSlug = part.state === "input-streaming" ? undefined : part.input?.toolkitSlug;
  const toolkitSlug = toolkit?.slug ?? inputSlug ?? "";
  const presentation = presentToolkit({
    slug: toolkitSlug,
    name: toolkit?.name ?? inputSlug ?? "an app",
  });
  const toolkitName = presentation.name;
  const toolkitIcon =
    presentation.kind === "webSearch"
      ? ({ type: "search" } as const)
      : ({ type: "toolkit", name: toolkitName, toolkitSlug } as const);

  switch (part.state) {
    case "input-streaming":
      return {
        icon: { type: "connection" },
        label: ongoingLabel("Requesting access"),
      };
    case "input-available":
      return { icon: toolkitIcon, label: ongoingLabel(`Requesting access to ${toolkitName}`) };
    case "output-error":
      return { icon: ALERT_ICON, label: "Connection request failed." };
    case "output-denied":
      return { icon: toolkitIcon, label: `Declined to connect ${toolkitName}.` };
    case "approval-requested":
    case "approval-responded":
      return { icon: toolkitIcon, label: ongoingLabel(`Requesting access to ${toolkitName}`) };
    case "output-available": {
      switch (part.output.outcome) {
        case "connected":
          return { icon: toolkitIcon, label: `Connected ${toolkitName}.` };
        case "alreadyConnected":
          return { icon: toolkitIcon, label: `${toolkitName} was already connected.` };
        case "cancelled":
          return { icon: toolkitIcon, label: `Declined to connect ${toolkitName}.` };
        case "failed":
          return {
            icon: toolkitIcon,
            label: settledLabel(`Couldn't connect ${toolkitName}: ${part.output.reason}`),
          };
      }
    }
  }
};
