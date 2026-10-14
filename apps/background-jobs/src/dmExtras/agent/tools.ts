import type { ToolSet } from "ai";
import type { Context } from "effect";
import type { PairAudience } from "#ai/tools/audience";
import { type Tool, Toolkit } from "@effect/ai";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Runtime } from "effect";
import { ToolAudience } from "#ai/tools/audience";
import { withReadTimeout } from "#circleAgent/toolTimeout";
import { ReadDirectMessages, ReadDirectMessagesLive } from "./readMessages.ts";
import {
  DmAgentToolTurn,
  type DmAgentToolTurnValue,
  SetReminder,
  SetReminderLive,
} from "./reminder.ts";

const DirectToolkit = Toolkit.make(ReadDirectMessages, SetReminder);

type DirectToolkitTools = (typeof DirectToolkit)["tools"];

type DirectToolServices = Exclude<
  Tool.Requirements<DirectToolkitTools[keyof DirectToolkitTools]>,
  CurrentUser | DmAgentToolTurn
>;

const DirectToolkitLive = DirectToolkit.toLayer(
  Effect.succeed({
    ReadDirectMessages: ReadDirectMessagesLive,
    SetReminder: SetReminderLive,
  } satisfies Toolkit.HandlersFrom<DirectToolkitTools>),
);

export const DirectReadToolkit = Toolkit.make(ReadDirectMessages);

export const DirectReadToolkitLive = DirectReadToolkit.toLayer(
  Effect.succeed({ ReadDirectMessages: ReadDirectMessagesLive } satisfies Toolkit.HandlersFrom<
    (typeof DirectReadToolkit)["tools"]
  >),
);

export interface BuildDmAgentToolsOptions {
  readonly member: Context.Tag.Service<typeof CurrentUser>;
  readonly audience: PairAudience;
  readonly turn: DmAgentToolTurnValue;
  readonly reminders: boolean;
}

export const buildDmAgentTools = Effect.fn("dmExtras.agent.tools")(function* ({
  member,
  audience,
  turn,
  reminders,
}: BuildDmAgentToolsOptions) {
  const runtime = yield* Effect.runtime<DirectToolServices>();

  const runPromise = Runtime.runPromise(runtime);
  const built = yield* effectToolkitToAiSdkToolset({
    toolkit: DirectToolkit,
    transformToolEffect: (effect) =>
      effect.pipe(
        Effect.provideService(ToolAudience, audience),
        Effect.provideService(CurrentUser, member),
        Effect.provideService(DmAgentToolTurn, turn),
      ),
    runtime,
  }).pipe(Effect.provide(DirectToolkitLive));
  const tools: ToolSet = {
    ReadDirectMessages: withReadTimeout({ original: built.ReadDirectMessages, runPromise }),
    ...(reminders ? { SetReminder: built.SetReminder } : {}),
  };

  yield* Effect.annotateCurrentSpan({ "dm_agent.reminders": reminders });

  return tools;
});
