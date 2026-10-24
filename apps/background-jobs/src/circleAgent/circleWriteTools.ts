import type { ToolSet } from "ai";
import type { NotepadToolServices } from "#circleAgent/notepad/tools";
import type { CircleAgentToolServices } from "./toolkitTools";
import type { BuildCircleAgentToolsOptions, CirclePlace } from "./toolkitTypes";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { makeConversationStatusTools } from "#circleAgent/conversationStatus/toolkit";
import { makeNotepadTools } from "#circleAgent/notepad/tools";
import { CircleAgentWriteLedger } from "./ledgerTypes";
import { makeSteerRunTools } from "./steerRunTool";
import { CircleWriteToolkit, CircleWriteToolkitLive } from "./toolkitTools";
import { CircleAgentToolTurn } from "./toolkitTypes";
import { makeCircleAgentWriteLedger } from "./writeLedger";

type BuildCircleWriteToolsOptions = Pick<
  BuildCircleAgentToolsOptions,
  "turnId" | "currentUser" | "timeZone"
> & {
  readonly place: CirclePlace;
  readonly steer: boolean;
  readonly status: boolean;
};

export const buildCircleWriteTools = Effect.fn("circleAgent.buildCircleWriteTools")(function* ({
  turnId,
  currentUser,
  timeZone,
  place: { audience, agentReply, notepad, steerRun, conversationStatus },
  steer,
  status,
}: BuildCircleWriteToolsOptions) {
  const runtime = yield* Effect.runtime<CircleAgentToolServices | NotepadToolServices>();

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
  const notepadTools = yield* makeNotepadTools({ turn: notepad, ledger: writeLedger });
  const steerTools = yield* Option.match(
    Option.filter(Option.fromNullable(steerRun), () => steer),
    {
      onNone: () => Effect.succeed<ToolSet>({}),
      onSome: (turn) => makeSteerRunTools({ turn, ledger: writeLedger }),
    },
  );
  const statusTools = yield* Option.match(
    Option.filter(Option.fromNullable(conversationStatus), () => status),
    {
      onNone: () => Effect.succeed<ToolSet>({}),
      onSome: (turn) => makeConversationStatusTools({ turn, ledger: writeLedger, currentUser }),
    },
  );

  return { ...tools, ...notepadTools.tools, ...steerTools, ...statusTools };
});
