import type { PartByType } from "$lib/components/agents/parts/types";
import { lowerFirst, ongoingLabel, settledLabel } from "./sentence";

export type PartActivityIcon =
  | { type: "brain" }
  | { type: "connection" }
  | { type: "dot" }
  | { type: "questions" }
  | { type: "search" }
  | { type: "toolkit"; name: string; toolkitSlug?: string }
  | { type: "tools" }
  | { type: "workbench" };

export interface PartActivity {
  icon: PartActivityIcon;
  label: string;
}

interface ToolkitMetadata {
  slug: string;
  name: string;
}

export type { ToolMetadataEntry, ToolProvider } from "./multiExecuteActivity";
export {
  formatNameList,
  formatProviderNames,
  getMultiExecuteActivity,
  getMultiExecuteToolSlugs,
  getToolProviders,
} from "./multiExecuteActivity";
export { getReasoningActivity, getReasoningDetail } from "./reasoningActivity";

const getToolSearchTerminalActivity = (state: string): PartActivity | undefined => {
  if (state === "output-error") {
    return { icon: { type: "search" }, label: "Tool search failed." };
  }

  if (state === "output-denied") {
    return { icon: { type: "search" }, label: "Tool search declined." };
  }
};

type SearchQueries = NonNullable<PartByType<"tool-COMPOSIO_SEARCH_TOOLS">["input"]>["queries"];

const getSearchSubject = (queries: SearchQueries) => {
  if (queries === undefined || queries.length === 0) return "tools";
  if (queries.length > 1) return `${queries.length} tools`;

  const useCase = queries[0]?.use_case;

  return useCase ? `a tool that can ${useCase}` : "a tool";
};

export const getSearchToolsActivity = (
  part: PartByType<"tool-COMPOSIO_SEARCH_TOOLS">,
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

export const getWorkbenchActivity = (
  part: PartByType<"tool-COMPOSIO_REMOTE_WORKBENCH">,
): PartActivity => {
  const icon = { type: "workbench" } as const;

  if (part.state === "output-error") return { icon, label: "Workbench failed." };
  if (part.state === "output-denied") return { icon, label: "Workbench declined." };

  const thought = part.state === "input-streaming" ? undefined : part.input?.thought?.trim();

  if (part.state !== "output-available") {
    if (!thought) return { icon, label: "Using workbench..." };

    return {
      icon,
      label: ongoingLabel(`Using workbench to ${lowerFirst(thought)}`),
    };
  }

  if (!thought) return { icon, label: "Used workbench." };

  return { icon, label: settledLabel(`Used workbench to ${lowerFirst(thought)}`) };
};

export const getMultiChoiceActivity = (part: PartByType<"tool-multiChoice">): PartActivity => {
  const questionCount = part.input?.questions?.length ?? 0;
  const questionNoun = questionCount === 1 ? "question" : "questions";

  switch (part.state) {
    case "input-streaming":
      return { icon: { type: "questions" }, label: "Asking questions..." };
    case "input-available":
      return { icon: { type: "questions" }, label: `Asking ${questionNoun}...` };
    case "output-available":
      return {
        icon: { type: "questions" },
        label: `Asked ${questionCount} ${questionNoun}.`,
      };
    case "output-error":
      return { icon: { type: "questions" }, label: "Questions failed." };
    case "output-denied":
      return { icon: { type: "questions" }, label: "Questions declined." };
    case "approval-requested":
    case "approval-responded":
      return { icon: { type: "questions" }, label: `Asking ${questionNoun}...` };
  }
};

export const getConnectionActivity = (
  part: PartByType<"tool-createConnection">,
  toolkit: ToolkitMetadata | undefined,
): PartActivity => {
  const inputSlug = part.state === "input-streaming" ? undefined : part.input?.toolkitSlug;
  const toolkitName = toolkit?.name ?? inputSlug ?? "an app";
  const toolkitIcon = {
    type: "toolkit",
    name: toolkitName,
    toolkitSlug: toolkit?.slug ?? inputSlug,
  } as const;

  switch (part.state) {
    case "input-streaming":
      return {
        icon: { type: "connection" },
        label: "Requesting access...",
      };
    case "input-available":
      return { icon: toolkitIcon, label: `Requesting access to ${toolkitName}...` };
    case "output-error":
      return { icon: { type: "connection" }, label: "Connection request failed." };
    case "output-denied":
      return { icon: toolkitIcon, label: `Declined to connect ${toolkitName}.` };
    case "approval-requested":
    case "approval-responded":
      return { icon: toolkitIcon, label: `Requesting access to ${toolkitName}...` };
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
            label: settledLabel(`Couldn't connect ${toolkitName} — ${part.output.reason}`),
          };
      }
    }
  }
};
