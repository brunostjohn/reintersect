import type { ToolSet } from "ai";
import type { CircleAgentWriteLedgerService } from "#circleAgent/ledgerTypes";
import type { ConversationStatusTurn } from "./types.ts";
import { type Tool, Toolkit } from "@effect/ai";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { CurrentUser } from "@reintersect/effect/services";
import { type Context, Effect } from "effect";
import { CircleAgentWriteLedger } from "#circleAgent/ledgerTypes";
import { SetConversationStatus, SetConversationStatusLive } from "./tool.ts";
import { CircleAgentStatusTurn } from "./types.ts";

export const ConversationStatusToolkit = Toolkit.make(SetConversationStatus);

export const ConversationStatusToolkitLive = ConversationStatusToolkit.toLayer(
  Effect.succeed({
    SetConversationStatus: SetConversationStatusLive,
  } satisfies Toolkit.HandlersFrom<(typeof ConversationStatusToolkit)["tools"]>),
);

type ConversationStatusToolkitTools = (typeof ConversationStatusToolkit)["tools"];

export type ConversationStatusToolServices = Exclude<
  Tool.Requirements<ConversationStatusToolkitTools[keyof ConversationStatusToolkitTools]>,
  CircleAgentStatusTurn | CircleAgentWriteLedger | CurrentUser
>;

export interface MakeConversationStatusToolsOptions {
  readonly turn: ConversationStatusTurn;
  readonly ledger: CircleAgentWriteLedgerService;
  readonly currentUser: Context.Tag.Service<typeof CurrentUser>;
}

export const makeConversationStatusTools = Effect.fn("circleAgent.makeConversationStatusTools")(
  function* ({ turn, ledger, currentUser }: MakeConversationStatusToolsOptions) {
    const runtime = yield* Effect.runtime<ConversationStatusToolServices>();

    const tools: ToolSet = yield* effectToolkitToAiSdkToolset({
      toolkit: ConversationStatusToolkit,
      runtime,
      transformToolEffect: (effect) =>
        effect.pipe(
          Effect.provideService(CircleAgentStatusTurn, turn),
          Effect.provideService(CircleAgentWriteLedger, ledger),
          Effect.provideService(CurrentUser, currentUser),
        ),
    }).pipe(Effect.provide(ConversationStatusToolkitLive));

    return tools;
  },
);
