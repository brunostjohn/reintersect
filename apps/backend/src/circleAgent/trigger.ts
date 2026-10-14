import type { CircleAgentTriggerMode } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type {
  CircleAgentEditSource,
  CircleAgentSource,
  CircleAgentThreadRoot,
  CircleAgentTriggered,
} from "#circleAgent/types";
import { containsAgentBlock, mentionsReintersect } from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Effect, Option } from "effect";

const NO_TRIGGER = Option.none<CircleAgentTriggered>();

const triggered = (mode: CircleAgentTriggerMode, repliesToId: string | null) =>
  Option.some<CircleAgentTriggered>({ mode, repliesToId });

const belongsToAgent = (root: CircleAgentThreadRoot) =>
  root.authorKind === "agent" || mentionsReintersect(root.content);

export const circleAgentTrigger = (source: CircleAgentSource) => {
  const mentioned = mentionsReintersect(source.content);

  if (source.authorKind !== "member" || source.sharedAcrossConnection) return NO_TRIGGER;
  if (source.kind === "post") return mentioned ? triggered("explicit", null) : NO_TRIGGER;

  const { threadRoot } = source;
  const addressed = mentioned || Option.contains(source.inlineReplyAuthorKind, "agent");

  if (Option.isNone(threadRoot)) return addressed ? triggered("explicit", source.id) : NO_TRIGGER;
  if (addressed) return triggered("explicit", threadRoot.value.id);
  if (belongsToAgent(threadRoot.value)) return triggered("implicit", threadRoot.value.id);

  return NO_TRIGGER;
};

export const addsReintersectMention = (previous: JSONContent, next: JSONContent) =>
  !mentionsReintersect(previous) && mentionsReintersect(next);

export const circleAgentEditTrigger = ({ source, previousContent }: CircleAgentEditSource) =>
  addsReintersectMention(previousContent, source.content) ? circleAgentTrigger(source) : NO_TRIGGER;

export const rejectAgentBlock = (content: JSONContent) =>
  Effect.fail(
    new InvalidArgumentException({
      argumentName: "content",
      message: "Only Reintersect can add a run or decision block",
    }),
  ).pipe(Effect.when(() => containsAgentBlock(content)));
