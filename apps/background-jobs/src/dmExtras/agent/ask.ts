import type { Tool as AiSdkTool } from "ai";
import type { CircleAgentLoopLabel, CircleAgentModelRoute } from "#circleAgent/loopTypes";
import type { DmAgentContext } from "./context.ts";
import { Array, Effect, Option, Record, Ref } from "effect";
import { usableTimeZone } from "#circleAgent/callStaging";
import { loadCircleAgentConnections } from "#circleAgent/connections";
import { runCircleAgentOutcomeLoop } from "#circleAgent/loop";
import { makeOutcomeTools, outcomeToolNames, withStagedCall } from "#circleAgent/outcomeTools";
import { buildCircleAgentTools } from "#circleAgent/toolkit";
import { CircleAgentToolPlace } from "#circleAgent/toolkitTypes";
import { DM_AGENT_ACTION_STORE } from "./actions.ts";
import { DM_AGENT_PROMPT_VERSION, dmAgentInstructions, dmAgentMessage } from "./prompt.ts";
import { makeDirectScheduleCallTool } from "./scheduleCall.ts";
import { buildDmAgentTools } from "./tools.ts";
import { DmAgentVideoWaitScheduling, DmAgentVideoWaitTurn } from "./videoWaitTypes.ts";

export interface DmAgentActions {
  readonly connections: boolean;
  readonly memoryWrites: boolean;
  readonly calls: boolean;
  readonly reminders: boolean;
  readonly runs: boolean;
  readonly reactions: boolean;
}

export const DM_AGENT_ACTIONS: DmAgentActions = {
  connections: true,
  memoryWrites: true,
  calls: true,
  reminders: true,
  runs: true,
  reactions: true,
};

export const DM_AGENT_OUTCOME_OPTIONS = {
  mode: "explicit",
  decisions: false,
  handoff: "unavailable",
} as const;

const SWITCHED_OUTCOMES: ReadonlyArray<readonly [string, keyof DmAgentActions]> = [
  ["StartRun", "runs"],
  ["React", "reactions"],
];

export const dmOutcomeToolNames = (actions: DmAgentActions) =>
  Array.filter(outcomeToolNames(DM_AGENT_OUTCOME_OPTIONS), (name) =>
    Array.every(SWITCHED_OUTCOMES, ([tool, action]) => tool !== name || actions[action]),
  );

const DM_AGENT_LOOP_LABEL = {
  spanName: "dm_agent_turn",
  feature: "dm-agent",
  prompt: { name: "dm-agent", version: DM_AGENT_PROMPT_VERSION },
} satisfies CircleAgentLoopLabel;

const connectionsState = (connections: Option.Option<Record<string, AiSdkTool>>) => {
  if (!DM_AGENT_ACTIONS.connections) return "off";

  return Option.isSome(connections) ? "available" : "none";
};

interface AskDmAgentOptions {
  readonly turnId: string;
  readonly sourceMessageId: string;
  readonly context: DmAgentContext;
  readonly route: CircleAgentModelRoute;
  readonly comeBack: Option.Option<string>;
}

export const askDmAgent = Effect.fn("dmExtras.agent.ask")(function* ({
  turnId,
  sourceMessageId,
  context,
  route,
  comeBack,
}: AskDmAgentOptions) {
  const videoWaits = yield* DmAgentVideoWaitScheduling;

  const { mentioner, partner, subject, capabilities, emoji } = context;
  const limitReached = yield* Ref.make(false);
  const offeredOutcomes = dmOutcomeToolNames(DM_AGENT_ACTIONS);
  const memoryWrites = DM_AGENT_ACTIONS.memoryWrites && capabilities.memory;
  const outcome = yield* makeOutcomeTools({
    ...DM_AGENT_OUTCOME_OPTIONS,
    emoji: { cap: emoji.cap, usable: emoji.usable },
    limitReached: Ref.get(limitReached),
    request: context.request,
    requestAsks: context.request.includes("?"),
    requestNamesAgents: [],
  });
  const connections = yield* Effect.if(DM_AGENT_ACTIONS.connections, {
    onTrue: () => loadCircleAgentConnections({ user: subject, connectedCircle: false }),
    onFalse: () => Effect.succeed(Option.none()),
  });
  const schedule = yield* makeDirectScheduleCallTool(
    usableTimeZone(Option.fromNullable(mentioner.timeZone)),
  );
  const directTools = yield* buildDmAgentTools({
    member: subject,
    audience: context.audience,
    turn: { sourceMessageId, timeZone: mentioner.timeZone },
    reminders: DM_AGENT_ACTIONS.reminders,
  });
  const tools = yield* buildCircleAgentTools({
    turnId,
    place: CircleAgentToolPlace.Direct({
      audience: context.audience,
      offers: {
        connections: DM_AGENT_ACTIONS.connections,
        memoryWrites,
        scheduleCall: DM_AGENT_ACTIONS.calls,
      },
      tools: directTools,
      store: DM_AGENT_ACTION_STORE,
    }),
    capabilities: { ...capabilities, decisions: false, pin: false },
    memoryPermissions: context.memoryPermissions,
    currentUser: subject,
    connections,
    outcomeTools: Record.filter(outcome.tools, (_, name) => Array.contains(offeredOutcomes, name)),
    callTools: schedule.tools,
    timeZone: mentioner.timeZone,
    inputModalities: route.model.inputModalities ?? [],
    onLimitReached: Ref.set(limitReached, true),
    onSlowCall: outcome.handOffSlowCall,
  }).pipe(
    Effect.provideService(DmAgentVideoWaitTurn, Option.some({ turnId, scheduling: videoWaits })),
  );

  yield* Effect.annotateCurrentSpan({
    "dm_agent.turn_id": turnId,
    "dm_agent.memory": capabilities.memory,
    "dm_agent.memory_writes": memoryWrites,
    "dm_agent.connections": Option.isSome(connections),
    "dm_agent.emoji_cap": emoji.cap,
    "dm_agent.came_back_for_video": Option.isSome(comeBack),
  });

  const run = yield* runCircleAgentOutcomeLoop({
    route,
    instructions: dmAgentInstructions({
      mentionerName: mentioner.name,
      partnerName: partner.name,
      memory: capabilities.memory,
      memoryWrites,
      connections: connectionsState(connections),
      reminders: DM_AGENT_ACTIONS.reminders,
      runs: DM_AGENT_ACTIONS.runs,
      calls: DM_AGENT_ACTIONS.calls,
      reactions: DM_AGENT_ACTIONS.reactions,
      emojiCap: emoji.cap,
      outcomeToolNames: offeredOutcomes,
    }),
    message: dmAgentMessage({ ...context, comeBack }),
    images: context.requestImages,
    tools,
    stopToolNames: offeredOutcomes,
    choice: Effect.zipWith(outcome.choice, schedule.staged, withStagedCall),
    label: DM_AGENT_LOOP_LABEL,
  });

  return { ...run, connectionsAvailable: Option.isSome(connections) };
});
