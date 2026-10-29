import type { FrozenStoryUnit } from "./types";
import { Array, Effect, Option } from "effect";
import { chatEntries, freezeChatTurns, loadChatRow } from "./chat";

type AgentRunUnit = Extract<FrozenStoryUnit, { readonly _tag: "AgentRun" }>;

export interface FreezeStoryAgentRunsOptions {
  readonly organizationId: string;
  readonly token: string;
  readonly runs: ReadonlyArray<AgentRunUnit>;
}

const freezeAgentRun = Effect.fn("publicLinks.snapshot.storyAgentRun")(function* (
  run: AgentRunUnit,
  { organizationId, token }: Omit<FreezeStoryAgentRunsOptions, "runs">,
) {
  const conversation = yield* loadChatRow({
    conversationId: run.conversationId,
    organizationId,
    eventIds: Option.some(run.messageIds),
  });

  if (Option.isNone(conversation)) return Option.none();

  const entries = chatEntries(conversation.value.events);

  if (!Array.isNonEmptyReadonlyArray(entries)) return Option.none();

  const frozen = yield* freezeChatTurns({
    conversation: conversation.value,
    entries,
    orgId: organizationId,
    token,
  });

  return Option.some({
    block: {
      _tag: "agentRun" as const,
      id: run.blockId,
      region: run.region,
      title: conversation.value.title ?? "",
      agent: frozen.agent,
      turns: frozen.turns,
    },
    resources: frozen.resources,
  });
});

export const freezeStoryAgentRuns = Effect.fn("publicLinks.snapshot.storyAgentRuns")(function* ({
  runs,
  ...options
}: FreezeStoryAgentRunsOptions) {
  const frozen = yield* Effect.forEach(runs, (run) => freezeAgentRun(run, options), {
    concurrency: 2,
  });

  return Array.getSomes(frozen);
});
