import { Array, Option } from "effect";
import { todosFromConversationRow } from "$lib/components/agents/model/conversationTodos";

export type PullRequestState = "open" | "merged" | "closed";

export type AgentOutcome =
  | { readonly kind: "waiting" }
  | { readonly kind: "running"; readonly step: string | null }
  | { readonly kind: "failed"; readonly detail: string | null }
  | {
      readonly kind: "pullRequest";
      readonly number: number;
      readonly repository: string;
      readonly state: PullRequestState;
      readonly url: string | null;
    }
  | { readonly kind: "summary"; readonly text: string }
  | { readonly kind: "steps"; readonly done: number; readonly total: number }
  | { readonly kind: "messages"; readonly count: number };

interface PullRequestFacts {
  readonly owner: string;
  readonly name: string;
  readonly pullRequestNumber: number | null;
  readonly pullRequestState: string | null;
  readonly pullRequestUrl: string | null;
}

interface OutcomeFacts {
  readonly hasError: boolean;
  readonly messageCount: number;
  readonly todos?: unknown;
  readonly codingSandbox?: { readonly repositories: ReadonlyArray<PullRequestFacts> } | null;
  readonly summaries?: ReadonlyArray<{ readonly summary: string }>;
}

interface OutcomeOptions {
  readonly conversation: OutcomeFacts;
  readonly waiting: boolean;
  readonly generating: boolean;
}

const pullRequestState = (state: string | null): PullRequestState => {
  const normalized = state?.toLowerCase();

  if (normalized === "merged") return "merged";
  if (normalized === "closed") return "closed";

  return "open";
};

const latestPullRequest = (conversation: OutcomeFacts) =>
  Array.findFirst(
    conversation.codingSandbox?.repositories ?? [],
    (repository) => repository.pullRequestNumber !== null,
  ).pipe(
    Option.map((repository) => ({
      kind: "pullRequest" as const,
      number: repository.pullRequestNumber ?? 0,
      repository: `${repository.owner}/${repository.name}`,
      state: pullRequestState(repository.pullRequestState),
      url: repository.pullRequestUrl,
    })),
  );

const latestSummary = (conversation: OutcomeFacts) =>
  Array.head(conversation.summaries ?? []).pipe(Option.map(({ summary }) => summary));

export const agentOutcome = ({
  conversation,
  waiting,
  generating,
}: OutcomeOptions): AgentOutcome => {
  const todos = todosFromConversationRow(conversation);
  const done = todos.filter((todo) => todo.status === "completed").length;

  if (waiting) return { kind: "waiting" };

  if (generating) {
    const step = Array.findFirst(todos, (todo) => todo.status === "in_progress");

    return { kind: "running", step: Option.getOrNull(Option.map(step, (todo) => todo.title)) };
  }

  if (conversation.hasError) {
    return { kind: "failed", detail: Option.getOrNull(latestSummary(conversation)) };
  }

  return latestPullRequest(conversation).pipe(
    Option.orElse(() =>
      latestSummary(conversation).pipe(Option.map((text) => ({ kind: "summary" as const, text }))),
    ),
    Option.getOrElse(
      (): AgentOutcome =>
        todos.length > 0
          ? { kind: "steps", done, total: todos.length }
          : { kind: "messages", count: conversation.messageCount },
    ),
  );
};
