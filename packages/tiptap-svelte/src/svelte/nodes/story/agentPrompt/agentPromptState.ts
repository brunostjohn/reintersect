import type { Node, ResolvedPos } from "@tiptap/pm/model";
import type { StoryAskInput, StoryBlockRun } from "#svelte/nodes/story/types.ts";
import {
  STORY_NODE,
  StoryAgentPromptAttrsSchema,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { getText, getTextSerializersFromSchema } from "@tiptap/core";
import { Array, Match, Option, pipe, Schema, String } from "effect";
import { privateSectionGate } from "#svelte/editor/editorExtensions/story/gateContext.svelte.ts";
import { STORY_INSTRUCTION_MAX_LENGTH } from "#svelte/nodes/story/limits.ts";

export type AgentPromptPhase = "draft" | "writing" | "failed";

export interface LocatedAgentPrompt {
  readonly node: Node;
  readonly pos: number;
}

interface AgentPromptPhaseOptions {
  readonly asked: boolean;
  readonly run: StoryBlockRun | undefined;
}

interface AgentPromptRequestOptions {
  readonly doc: Node;
  readonly prompt: LocatedAgentPrompt;
}

interface AgentPromptAtOptions {
  readonly doc: Node;
  readonly pos: number;
}

const decodePromptAttrs = Schema.decodeUnknownOption(StoryAgentPromptAttrsSchema);

const isAgentPrompt = (node: Node) => node.type.name === STORY_NODE.agentPrompt;

const runPhase = ({ state }: StoryBlockRun) =>
  Match.value(state).pipe(
    Match.whenOr("queued", "writing", () => Option.some<AgentPromptPhase>("writing")),
    Match.when("failed", () => Option.some<AgentPromptPhase>("failed")),
    Match.orElse(() => Option.none<AgentPromptPhase>()),
  );

export const agentPromptPhase = ({ asked, run }: AgentPromptPhaseOptions) =>
  pipe(
    Option.fromNullable(run),
    Option.flatMap(runPhase),
    Option.getOrElse((): AgentPromptPhase => (asked ? "writing" : "draft")),
  );

export const agentPromptAround = ($pos: ResolvedPos) =>
  pipe(
    Array.makeBy($pos.depth, (index) => $pos.depth - index),
    Array.findFirst((depth) =>
      isAgentPrompt($pos.node(depth))
        ? Option.some<LocatedAgentPrompt>({ node: $pos.node(depth), pos: $pos.before(depth) })
        : Option.none(),
    ),
  );

export const agentPromptAt = ({ doc, pos }: AgentPromptAtOptions) =>
  pipe(
    Option.fromNullable(doc.nodeAt(pos)),
    Option.filter(isAgentPrompt),
    Option.map((node): LocatedAgentPrompt => ({ node, pos })),
  );

const promptText = (node: Node) =>
  getText(node, { textSerializers: getTextSerializersFromSchema(node.type.schema) });

export const agentPromptLength = (node: Node) => promptText(node).length;

export const agentPromptText = (node: Node) =>
  pipe(
    promptText(node).trim(),
    Option.liftPredicate(
      (text: string) => String.isNonEmpty(text) && text.length <= STORY_INSTRUCTION_MAX_LENGTH,
    ),
  );

export const agentPromptRequest = ({ doc, prompt }: AgentPromptRequestOptions) =>
  pipe(
    decodePromptAttrs(prompt.node.attrs),
    Option.filter(({ state }) => state === "draft"),
    Option.flatMapNullable(({ blockId }) => blockId),
    Option.flatMap((blockId) =>
      Option.map(
        agentPromptText(prompt.node),
        (text): StoryAskInput => ({
          blockId,
          prompt: text,
          gate: Option.getOrNull(privateSectionGate(doc.resolve(prompt.pos))),
        }),
      ),
    ),
  );
