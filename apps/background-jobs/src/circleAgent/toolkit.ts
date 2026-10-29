import type { ToolResultOutput } from "@ai-sdk/provider-utils";
import type { Tool as AiSdkTool, ToolSet } from "ai";
import type { DmReachTurnFacts } from "#circleAgent/dmReach/index";
import type { LedgerTaintGate } from "./ledgerTypes";
import type { CircleAgentToolServices } from "./toolkitTools";
import type { BuildCircleAgentToolsOptions, CirclePlace } from "./toolkitTypes";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Option, Record, Runtime } from "effect";
import { lookupEmojiModelOutput } from "#ai/lookupEmojiModelOutput";
import { nativeImagesModelOutput } from "#ai/nativeImagesModelOutput";
import { renderAssetPageModelOutput } from "#ai/renderAssetPageModelOutput";
import { ToolAudience } from "#ai/tools/audience";
import { readCircleChatImageIds } from "#ai/tools/circleChat/readCircleChat";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { readConversationImageIds } from "#ai/tools/readConversation";
import { AssetViewContext } from "#ai/tools/viewAsset";
import { viewAssetModelOutput } from "#ai/viewAssetModelOutput";
import { waitForVideoModelOutput } from "#ai/waitForVideoModelOutput";
import { SetConversationStatus } from "#circleAgent/conversationStatus/tool";
import {
  dmReachOffered,
  makeDmReachSearch,
  makeReadMyDirectMessages,
  ReadMyDirectMessages,
} from "#circleAgent/dmReach/index";
import { NOTE_TOOL_NAMES, ROUTINE_TOOL_NAMES, WATCH_TOOL_NAMES } from "#circleAgent/notepad/tools";
import { ReadDirectMessages, readDirectMessagesImageIds } from "#dmExtras/agent/readMessages";
import { DirectScopedToolkit, DirectScopedToolkitLive } from "#dmExtras/agent/scopedTools";
import { buildCircleWriteTools } from "./circleWriteTools";
import { CIRCLE_AGENT_CONNECTION_TOOL_NAMES } from "./connections";
import { makeDmTaintGate } from "./dmTaint";
import { withActionLedger } from "./ledgerTools";
import { allowsWrite, circleAgentModeTraits, offersOutcome } from "./modes";
import { PinToCircle, pinToCircleOffered } from "./pinToCircle";
import { SCHEDULE_CALL_TOOL_NAME } from "./scheduleCallTool";
import { checkBackOffered, ScheduleCheckBack } from "./scheduleCheckBack";
import { SteerRun } from "./steerRunTool";
import {
  MEMORY_EXTRAS_TOOL_NAMES,
  MEMORY_READ_TOOL_NAMES,
  MEMORY_WRITE_TOOL_NAMES,
  READ_TOOL_NAMES,
  SharedAgentToolkit,
  SharedAgentToolkitLive,
  STORY_TOOL_NAMES,
  TIMED_TOOL_NAMES,
} from "./toolkitTools";
import { CircleAgentToolPlace } from "./toolkitTypes";
import { withReadTimeout } from "./toolTimeout";
import { CIRCLE_AGENT_ACTION_STORE } from "./turnState";
import { circleVideoWaitTurn } from "./videoWaitTool";
import { CircleAgentVideoWaitTurn } from "./videoWaitTypes";

interface DmReachToolsOptions {
  readonly facts: DmReachTurnFacts;
  readonly gatedToolNames: ReadonlyArray<string>;
}

const buildDmReachTools = Effect.fn("circleAgent.buildDmReachTools")(function* ({
  facts,
  gatedToolNames,
}: DmReachToolsOptions) {
  const readTools = yield* makeReadMyDirectMessages(facts);
  const searchTools = yield* makeDmReachSearch(facts);
  const taint = yield* makeDmTaintGate({
    turnId: facts.turnId,
    circleId: facts.audience.circleId,
    askerMemberId: facts.asker.memberId,
    toolNames: gatedToolNames,
  });
  const tools: ToolSet = { ...readTools, ...searchTools };

  return { tools, taint: Option.some<LedgerTaintGate>(taint) };
});

const NO_DM_REACH = {
  tools: Record.empty<string, AiSdkTool>(),
  taint: Option.none<LedgerTaintGate>(),
};

type CircleOffersOptions = Pick<
  BuildCircleAgentToolsOptions,
  "capabilities" | "memoryPermissions" | "connections"
> & { readonly place: CirclePlace };

const circleOffers = ({
  capabilities,
  memoryPermissions,
  connections,
  place,
}: CircleOffersOptions) => {
  const { mode, notepad } = place;
  const traits = circleAgentModeTraits(mode);

  return {
    memoryWrites:
      capabilities.memory && allowsWrite(traits, "memory") && !memoryPermissions.connectedCircle,
    connections: Option.isSome(connections) && traits.connectionTools,
    pin: pinToCircleOffered({ traits, pin: capabilities.pin }),
    checkBack: checkBackOffered(traits),
    scheduleCall: offersOutcome(traits, "ScheduleCall"),
    integrations: traits.integrationTools,
    notes: allowsWrite(traits, "note"),
    routines: allowsWrite(traits, "routine"),
    watches: allowsWrite(traits, "watch"),
    steer: allowsWrite(traits, "steer") && place.steerRun !== undefined,
    status: allowsWrite(traits, "status") && place.conversationStatus !== undefined,
    dmReach:
      traits.dmReach &&
      dmReachOffered({ trigger: mode, external: notepad.external, connected: notepad.connected }),
    reads:
      notepad.external || notepad.connected
        ? Array.difference(READ_TOOL_NAMES, STORY_TOOL_NAMES)
        : READ_TOOL_NAMES,
  };
};

export const buildCircleAgentTools = Effect.fn("circleAgent.buildTools")(function* ({
  turnId,
  place,
  capabilities,
  memoryPermissions,
  currentUser,
  connections,
  integrationTools = {},
  outcomeTools,
  callTools,
  timeZone,
  inputModalities,
  onLimitReached,
  onSlowCall,
}: BuildCircleAgentToolsOptions) {
  const runtime = yield* Effect.runtime<CircleAgentToolServices>();

  const runPromise = Runtime.runPromise(runtime);
  const todoSemaphore = yield* Effect.makeSemaphore(1);
  const { audience } = place;
  const emojiCircleIds = CircleAgentToolPlace.$match(place, {
    Circle: (circle) => [circle.audience.circleId],
    Direct: (direct) => direct.audience.allowedCircleIds,
  });
  const offers = CircleAgentToolPlace.$match(place, {
    Circle: (circle) =>
      circleOffers({ capabilities, memoryPermissions, connections, place: circle }),
    Direct: (direct) => ({
      memoryWrites: direct.offers.memoryWrites,
      connections: direct.offers.connections && Option.isSome(connections),
      pin: false,
      checkBack: false,
      scheduleCall: direct.offers.scheduleCall,
      integrations: false,
      notes: false,
      routines: false,
      watches: false,
      steer: false,
      status: false,
      dmReach: false,
      reads: READ_TOOL_NAMES,
    }),
  });
  const videoWaitTurn = CircleAgentToolPlace.$match(place, {
    Circle: (circle) => circleVideoWaitTurn({ turnId, currentUser, place: circle }),
    Direct: () => Option.none(),
  });
  const withToolContext = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.provideService(ToolAudience, audience),
      Effect.provideService(CurrentUser, currentUser),
      Effect.provideService(AgentConversationContext, {
        emojiCircleIds,
        todoSemaphore,
        memory: memoryPermissions,
      }),
      Effect.provideService(AssetViewContext, { codingEnabled: false, inputModalities }),
      Effect.provideService(CircleAgentVideoWaitTurn, videoWaitTurn),
    );
  const handlerTools = yield* effectToolkitToAiSdkToolset({
    toolkit: SharedAgentToolkit,
    transformToolEffect: withToolContext,
    runtime,
  }).pipe(Effect.provide(SharedAgentToolkitLive));
  const directScopedTools: ToolSet = yield* CircleAgentToolPlace.$match(place, {
    Circle: () => Effect.succeed({}),
    Direct: () =>
      effectToolkitToAiSdkToolset({
        toolkit: DirectScopedToolkit,
        transformToolEffect: withToolContext,
        runtime,
      }).pipe(Effect.provide(DirectScopedToolkitLive)),
  });
  const placeTools = yield* CircleAgentToolPlace.$match(place, {
    Circle: (circle) =>
      buildCircleWriteTools({
        turnId,
        currentUser,
        timeZone,
        place: circle,
        steer: offers.steer,
        status: offers.status,
      }),
    Direct: (direct) => Effect.succeed(direct.tools),
  });
  const dmReach = yield* CircleAgentToolPlace.$match(place, {
    Circle: (circle) =>
      Effect.if(offers.dmReach, {
        onTrue: () =>
          buildDmReachTools({
            facts: { turnId, asker: currentUser, audience: circle.audience, inputModalities },
            gatedToolNames: Record.keys(integrationTools),
          }),
        onFalse: () => Effect.succeed(NO_DM_REACH),
      }),
    Direct: () => Effect.succeed(NO_DM_REACH),
  });
  const directToolNames = CircleAgentToolPlace.$match(place, {
    Circle: () => Array.empty<string>(),
    Direct: (direct) => Record.keys(direct.tools),
  });

  const withModelOutput = <T extends AiSdkTool>(
    tool: T,
    toOutput: (
      options: Parameters<NonNullable<T["toModelOutput"]>>[0],
    ) => Effect.Effect<
      ToolResultOutput,
      unknown,
      CircleAgentToolServices | ToolAudience | CurrentUser
    >,
  ) => ({
    ...tool,
    toModelOutput: (options: Parameters<NonNullable<T["toModelOutput"]>>[0]) =>
      toOutput(options).pipe(
        Effect.provideService(ToolAudience, audience),
        Effect.provideService(CurrentUser, currentUser),
        runPromise,
      ),
  });

  const modelTools: ToolSet = {
    ...handlerTools,
    ...dmReach.tools,
    ...directScopedTools,
    ...placeTools,
    ViewAsset: withModelOutput(handlerTools.ViewAsset, ({ input, output }) =>
      viewAssetModelOutput({ codingEnabled: false, inputModalities, input, output }),
    ),
    RenderAssetPage: withModelOutput(handlerTools.RenderAssetPage, ({ input, output }) =>
      renderAssetPageModelOutput({ inputModalities, input, output }),
    ),
    WaitForVideo: withModelOutput(handlerTools.WaitForVideo, ({ input, output }) =>
      waitForVideoModelOutput({ codingEnabled: false, inputModalities, input, output }),
    ),
    LookupEmoji: withModelOutput(handlerTools.LookupEmoji, ({ output }) =>
      lookupEmojiModelOutput(output),
    ),
    ReadCircleChat: withModelOutput(handlerTools.ReadCircleChat, ({ output }) =>
      nativeImagesModelOutput({
        inputModalities,
        output,
        assetIds: readCircleChatImageIds(output),
      }),
    ),
    ReadConversation: withModelOutput(handlerTools.ReadConversation, ({ output }) =>
      nativeImagesModelOutput({
        inputModalities,
        output,
        assetIds: readConversationImageIds(output),
      }),
    ),
    ...Option.match(Record.get(placeTools, ReadDirectMessages.name), {
      onNone: () => ({}),
      onSome: (tool) => ({
        [ReadDirectMessages.name]: withModelOutput(tool, ({ output }) =>
          nativeImagesModelOutput({
            inputModalities,
            output,
            assetIds: readDirectMessagesImageIds(output),
          }),
        ),
      }),
    }),
  };

  const allowed = Array.flatten([
    offers.reads,
    capabilities.memory ? MEMORY_READ_TOOL_NAMES : [],
    capabilities.memory && capabilities.memoryExtras ? MEMORY_EXTRAS_TOOL_NAMES : [],
    offers.memoryWrites ? MEMORY_WRITE_TOOL_NAMES : [],
    offers.connections ? CIRCLE_AGENT_CONNECTION_TOOL_NAMES : [],
    offers.pin ? [PinToCircle.name] : [],
    offers.checkBack ? [ScheduleCheckBack.name] : [],
    offers.scheduleCall ? [SCHEDULE_CALL_TOOL_NAME] : [],
    offers.integrations ? Record.keys(integrationTools) : [],
    offers.notes ? NOTE_TOOL_NAMES : [],
    offers.routines ? ROUTINE_TOOL_NAMES : [],
    offers.watches ? WATCH_TOOL_NAMES : [],
    offers.steer ? [SteerRun.name] : [],
    offers.status ? [SetConversationStatus.name] : [],
    offers.dmReach ? [ReadMyDirectMessages.name] : [],
    directToolNames,
    Record.keys(outcomeTools),
  ]);
  const assembled: ToolSet = {
    ...modelTools,
    ...Option.getOrElse(connections, (): Record<string, AiSdkTool> => ({})),
    ...integrationTools,
    ...callTools,
    ...outcomeTools,
  };
  const offered = Record.filter(assembled, (_, name) => Array.contains(allowed, name));
  const timedNames = Array.append(TIMED_TOOL_NAMES, ReadMyDirectMessages.name);
  const timed = Record.map(
    Record.filter(offered, (_, name) => Array.contains(timedNames, name)),
    (original) => withReadTimeout({ original, runPromise }),
  );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.turn_id": turnId,
    "circle_agent.place": place._tag,
    "circle_agent.mode": CircleAgentToolPlace.$match(place, {
      Circle: ({ mode }) => mode,
      Direct: () => "direct",
    }),
    "circle_agent.tool_count": Record.size(offered),
  });

  return yield* withActionLedger({
    turnId,
    actor: CircleAgentToolPlace.$match(place, {
      Circle: ({ connectionActor }) => connectionActor,
      Direct: () => ({
        memberId: currentUser.memberId,
        orgId: currentUser.orgId,
        personalConnections: !memoryPermissions.connectedCircle,
      }),
    }),
    connectionWriteLimit: CircleAgentToolPlace.$match(place, {
      Circle: ({ mode }) => circleAgentModeTraits(mode).connectionWriteLimit,
      Direct: () => undefined,
    }),
    tools: { ...offered, ...timed },
    onLimitReached,
    onSlowCall,
    store: CircleAgentToolPlace.$match(place, {
      Circle: () => CIRCLE_AGENT_ACTION_STORE,
      Direct: (direct) => direct.store,
    }),
    taint: Option.getOrUndefined(dmReach.taint),
  });
});
