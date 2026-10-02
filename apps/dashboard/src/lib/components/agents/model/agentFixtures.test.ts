import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { AgentScriptMessage } from "@reintersect/database/agentFixtures";
import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { ChatTransport } from "ai";
import {
  AGENT_ERROR_KINDS,
  AGENT_KITCHEN_SINK_MANIFEST,
  AGENT_SCRIPTS,
  ASSISTANT_VARIANTS,
  PROMPT_VARIANTS,
} from "@reintersect/database/agentFixtures";
import { foldAssistantTranscript } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "vitest";
import { getChainToolSlugs } from "$lib/components/agents/messages/chainFacts";
import { isChainPart, isErrorPart } from "$lib/components/agents/messages/messageSegments";

const NON_RENDERING_VARIANTS = ["segments.whitespaceOnlyText", "segments.inertPartsOnly"];

const assistantMessages = ASSISTANT_VARIANTS.map(({ message }) => message);

const foldOf = (message: AgentUIMessage) =>
  foldAssistantTranscript(message.parts as readonly TranscriptPart[]);

const visibleChainParts = (message: AgentUIMessage) =>
  foldOf(message).items.flatMap(({ hidden, partIndex }) => {
    const part = message.parts[partIndex];

    return !hidden && part !== undefined && isChainPart(part) ? [{ part, partIndex }] : [];
  });

const rendersSomething = (message: AgentUIMessage) => {
  const { segments, items } = foldOf(message);

  return segments.some(
    ({ kind, anchor }) =>
      kind !== "chain" ||
      items.some(({ hidden, segmentAnchor }) => !hidden && segmentAnchor === anchor),
  );
};

describe("agent kitchen-sink fixtures", () => {
  it("produces messages the real AgentUIMessage union accepts", () => {
    const messages = assistantMessages satisfies AgentUIMessage[];

    expect(messages.length).toBeGreaterThan(0);
  });

  it("mints only cuid2-shaped ids so the Cuid2-gated mutators accept them", () => {
    const offenders = AGENT_KITCHEN_SINK_MANIFEST.filter(({ id }) => !/^[0-9a-z]{2,32}$/.test(id));

    expect(offenders).toStrictEqual([]);
  });

  it("gives every variant a unique id", () => {
    const ids = AGENT_KITCHEN_SINK_MANIFEST.map(({ id }) => id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("renders every assistant variant except the two designed to render nothing", () => {
    const silent = ASSISTANT_VARIANTS.filter(({ message }) => !rendersSomething(message)).map(
      ({ name }) => name,
    );

    expect(silent).toStrictEqual(NON_RENDERING_VARIANTS);
  });

  it("covers every segment kind the renderer knows about", () => {
    const kinds = new Set(
      ASSISTANT_VARIANTS.flatMap(({ message }) => foldOf(message).segments.map(({ kind }) => kind)),
    );

    expect([...kinds].sort()).toStrictEqual(["chain", "error", "text"]);
  });

  it("covers every chain part type the renderer knows about", () => {
    const chainTypes = new Set(
      ASSISTANT_VARIANTS.flatMap(({ message }) =>
        visibleChainParts(message).map(({ part }) => part.type),
      ),
    );

    expect([...chainTypes].sort()).toStrictEqual([
      "reasoning",
      "tool-ConnectorWorkbench",
      "tool-ExecuteConnectorTools",
      "tool-SearchConnectorTools",
      "tool-createConnection",
      "tool-multiChoice",
    ]);
  });

  it("reaches every tool part state", () => {
    const states = new Set(
      ASSISTANT_VARIANTS.flatMap(({ message }) =>
        visibleChainParts(message).flatMap(({ part }) => ("state" in part ? [part.state] : [])),
      ),
    );

    expect([...states].sort()).toStrictEqual([
      "approval-requested",
      "approval-responded",
      "done",
      "input-available",
      "input-streaming",
      "output-available",
      "output-denied",
      "output-error",
      "streaming",
    ]);
  });

  it("reaches every agent error kind and phase", () => {
    const errors = ASSISTANT_VARIANTS.flatMap(({ message }) =>
      foldOf(message).segments.flatMap(({ kind, anchor }) => {
        const part = message.parts[anchor];

        return kind === "error" && part !== undefined && isErrorPart(part) ? [part.data] : [];
      }),
    );

    expect([...new Set(errors.map(({ kind }) => kind))].sort()).toStrictEqual(
      [...AGENT_ERROR_KINDS].sort(),
    );
    expect([...new Set(errors.map(({ phase }) => phase))].sort()).toStrictEqual([
      "failed",
      "recovered",
      "retrying",
    ]);
  });

  it("keeps tool slugs resolvable for the chain summary", () => {
    const slugs = ASSISTANT_VARIANTS.flatMap(({ message }) =>
      getChainToolSlugs(visibleChainParts(message)),
    );

    expect(slugs.length).toBeGreaterThan(0);
  });

  it("keeps user prompts inside the agentPrompt node set", () => {
    const allowed = new Set([
      "doc",
      "paragraph",
      "text",
      "hardBreak",
      "bulletList",
      "orderedList",
      "listItem",
      "mention",
      "emoji",
    ]);
    const nodeTypes = (node: { type?: string; content?: unknown[] }): string[] => [
      ...(node.type === undefined ? [] : [node.type]),
      ...((node.content ?? []) as { type?: string; content?: unknown[] }[]).flatMap(nodeTypes),
    ];

    const offenders = PROMPT_VARIANTS.flatMap(({ content }) => nodeTypes(content)).filter(
      (type) => !allowed.has(type),
    );

    expect([...new Set(offenders)]).toStrictEqual([]);
  });
});

describe("agent script fixtures", () => {
  it("produces messages and transports the real AgentUIMessage union accepts", () => {
    const scripts = Object.values(AGENT_SCRIPTS);
    const messages = scripts.flatMap(({ build }) => build().get()) satisfies AgentUIMessage[];
    scripts.map(({ build }) => build().transport()) satisfies ChatTransport<AgentScriptMessage>[];

    expect(messages.length).toBeGreaterThan(0);
  });
});
