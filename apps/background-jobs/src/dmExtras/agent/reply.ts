import type { AgentBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { CircleAgentReplyRoom } from "#circleAgent/contextTypes";
import type { ReplyLead } from "#circleAgent/turnOutcomeTypes";
import type { CircleAgentActionRecord } from "#circleAgent/turnTypes";
import type { DmPair } from "#dmExtras/types";
import { documentNode, paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, type Option } from "effect";
import { FAILED_REPLY } from "#circleAgent/copy";
import { agentReplyDocument } from "#circleAgent/document";
import { leadParts } from "#circleAgent/turnOutcome";
import { hasRecordedChange } from "#circleAgent/turnReport";
import { loadDmTurnReport } from "./report.ts";

export type DmAgentOutcome =
  | "answer"
  | "run"
  | "handoff"
  | "call"
  | "reaction"
  | "report"
  | "no_model"
  | "paused"
  | "failed"
  | "skipped";

export interface DmAgentAnswer {
  readonly outcome: DmAgentOutcome;
  readonly content: Option.Option<JSONContent>;
}

export const dmAgentAnswer = (
  outcome: DmAgentOutcome,
  content: Option.Option<JSONContent>,
): DmAgentAnswer => ({ outcome, content });

export const textReply = (text: string) => documentNode([paragraphNode([textNode(text)])]);

export interface ComposeDmReplyOptions {
  readonly lead: ReplyLead;
  readonly block: Option.Option<AgentBlockAttrs>;
  readonly actions: ReadonlyArray<CircleAgentActionRecord>;
  readonly pair: DmPair;
  readonly asker: { readonly memberId: string; readonly name: string };
  readonly room: CircleAgentReplyRoom;
}

export const composeDmReply = Effect.fn("dmExtras.agent.composeReply")(function* ({
  lead,
  block,
  actions,
  pair,
  asker,
  room,
}: ComposeDmReplyOptions) {
  const changed = hasRecordedChange(actions);
  const report = yield* Effect.if(changed, {
    onTrue: () =>
      loadDmTurnReport({ actions, pair, member: { id: asker.memberId, name: asker.name } }),
    onFalse: () => Effect.succeed(Array.empty()),
  });
  const { markdown, footer } = leadParts(lead);

  yield* Effect.annotateCurrentSpan({
    "dm_agent.reply_lead": lead._tag,
    "dm_agent.changed": changed,
  });

  return yield* agentReplyDocument({
    markdown,
    block,
    footer: [...footer, ...report],
    room,
  }).pipe(
    Effect.catchTags({
      EmptyAgentReplyError: () => Effect.succeed(textReply(FAILED_REPLY)),
      InvalidAgentReplyError: () => Effect.succeed(textReply(FAILED_REPLY)),
    }),
  );
});
