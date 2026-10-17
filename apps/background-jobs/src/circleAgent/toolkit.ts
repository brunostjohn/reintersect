import type { Tool as AiSdkTool, ToolSet } from "ai";
import type { CircleAgentToolServices } from "./toolkitTools";
import type { BuildCircleAgentToolsOptions, CirclePlace } from "./toolkitTypes";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Option, Record, Runtime } from "effect";
import { lookupEmojiModelOutput } from "#ai/lookupEmojiModelOutput";
import { renderAssetPageModelOutput } from "#ai/renderAssetPageModelOutput";
import { ToolAudience } from "#ai/tools/audience";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { AssetViewContext } from "#ai/tools/viewAsset";
import { viewAssetModelOutput } from "#ai/viewAssetModelOutput";
import { DirectScopedToolkit, DirectScopedToolkitLive } from "#dmExtras/agent/scopedTools";
import { CIRCLE_AGENT_CONNECTION_TOOL_NAMES } from "./connections";
import { withActionLedger } from "./ledgerTools";
import { CircleAgentWriteLedger } from "./ledgerTypes";
import { PinToCircle, pinToCircleOffered } from "./pinToCircle";
import { SCHEDULE_CALL_TOOL_NAME } from "./scheduleCallTool";
import { checkBackOffered, ScheduleCheckBack } from "./scheduleCheckBack";
import {
  CircleWriteToolkit,
  CircleWriteToolkitLive,
  MEMORY_EXTRAS_TOOL_NAMES,
  MEMORY_READ_TOOL_NAMES,
  MEMORY_WRITE_TOOL_NAMES,
  READ_TOOL_NAMES,
  SharedAgentToolkit,
  SharedAgentToolkitLive,
  TIMED_TOOL_NAMES,
} from "./toolkitTools";
import { CircleAgentToolPlace, CircleAgentToolTurn } from "./toolkitTypes";
import { withReadTimeout } from "./toolTimeout";
import { CIRCLE_AGENT_ACTION_STORE } from "./turnState";
import { makeCircleAgentWriteLedger } from "./writeLedger";

type BuildCircleWriteToolsOptions = Pick<
  BuildCircleAgentToolsOptions,
  "turnId" | "currentUser" | "timeZone"
> & { readonly place: CirclePlace };

const buildCircleWriteTools = Effect.fn("circleAgent.buildCircleWriteTools")(function* ({
  turnId,
  currentUser,
  timeZone,
  place: { audience, agentReply },
}: BuildCircleWriteToolsOptions) {
  const runtime = yield* Effect.runtime<CircleAgentToolServices>();

  const writeLedger = yield* makeCircleAgentWriteLedger(turnId);
  const toolTurn = {
    turnId,
    organizationId: currentUser.orgId,
    postId: audience.sourcePostId,
    circleId: audience.circleId,
    threadRootId: agentReply.threadRootId,
    promiseReplyId: agentReply.replyId,
    timeZone,
  };
  const tools: ToolSet = yield* effectToolkitToAiSdkToolset({
    toolkit: CircleWriteToolkit,
    transformToolEffect: (effect) =>
      effect.pipe(
        Effect.provideService(CurrentUser, currentUser),
        Effect.provideService(CircleAgentToolTurn, toolTurn),
        Effect.provideService(CircleAgentWriteLedger, writeLedger),
      ),
    runtime,
  }).pipe(Effect.provide(CircleWriteToolkitLive));

  return tools;
});

type CircleOffersOptions = Pick<
  BuildCircleAgentToolsOptions,
  "capabilities" | "memoryPermissions" | "connections"
> & { readonly place: CirclePlace };

const circleOffers = ({
  capabilities,
  memoryPermissions,
  connections,
  place: { mode },
}: CircleOffersOptions) => {
  const settled = mode === "checkBack";

  return {
    memoryWrites: capabilities.memory && !settled && !memoryPermissions.connectedCircle,
    connections: Option.isSome(connections) && !settled,
    pin: pinToCircleOffered({ mode, pin: capabilities.pin }),
    checkBack: checkBackOffered(mode),
    scheduleCall: !settled,
    integrations: !settled,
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
    }),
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
    Circle: (circle) => buildCircleWriteTools({ turnId, currentUser, timeZone, place: circle }),
    Direct: (direct) => Effect.succeed(direct.tools),
  });
  const directToolNames = CircleAgentToolPlace.$match(place, {
    Circle: () => Array.empty<string>(),
    Direct: (direct) => Record.keys(direct.tools),
  });

  const modelTools: ToolSet = {
    ...handlerTools,
    ...directScopedTools,
    ...placeTools,
    ViewAsset: {
      ...handlerTools.ViewAsset,
      toModelOutput: ({
        input,
        output,
      }: Parameters<NonNullable<typeof handlerTools.ViewAsset.toModelOutput>>[0]) =>
        viewAssetModelOutput({ codingEnabled: false, inputModalities, input, output }).pipe(
          Effect.provideService(ToolAudience, audience),
          Effect.provideService(CurrentUser, currentUser),
          runPromise,
        ),
    },
    RenderAssetPage: {
      ...handlerTools.RenderAssetPage,
      toModelOutput: ({
        input,
        output,
      }: Parameters<NonNullable<typeof handlerTools.RenderAssetPage.toModelOutput>>[0]) =>
        renderAssetPageModelOutput({ inputModalities, input, output }).pipe(
          Effect.provideService(ToolAudience, audience),
          Effect.provideService(CurrentUser, currentUser),
          runPromise,
        ),
    },
    LookupEmoji: {
      ...handlerTools.LookupEmoji,
      toModelOutput: ({
        output,
      }: Parameters<NonNullable<typeof handlerTools.LookupEmoji.toModelOutput>>[0]) =>
        lookupEmojiModelOutput(output).pipe(
          Effect.provideService(CurrentUser, currentUser),
          runPromise,
        ),
    },
  };

  const allowed = Array.flatten([
    READ_TOOL_NAMES,
    capabilities.memory ? MEMORY_READ_TOOL_NAMES : [],
    capabilities.memory && capabilities.memoryExtras ? MEMORY_EXTRAS_TOOL_NAMES : [],
    offers.memoryWrites ? MEMORY_WRITE_TOOL_NAMES : [],
    offers.connections ? CIRCLE_AGENT_CONNECTION_TOOL_NAMES : [],
    offers.pin ? [PinToCircle.name] : [],
    offers.checkBack ? [ScheduleCheckBack.name] : [],
    offers.scheduleCall ? [SCHEDULE_CALL_TOOL_NAME] : [],
    offers.integrations ? Record.keys(integrationTools) : [],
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
  const timed = Record.map(
    Record.filter(offered, (_, name) => Array.contains(TIMED_TOOL_NAMES, name)),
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
    actor: {
      memberId: currentUser.memberId,
      orgId: currentUser.orgId,
      personalConnections: !memoryPermissions.connectedCircle,
    },
    tools: { ...offered, ...timed },
    onLimitReached,
    onSlowCall,
    store: CircleAgentToolPlace.$match(place, {
      Circle: () => CIRCLE_AGENT_ACTION_STORE,
      Direct: (direct) => direct.store,
    }),
  });
});
