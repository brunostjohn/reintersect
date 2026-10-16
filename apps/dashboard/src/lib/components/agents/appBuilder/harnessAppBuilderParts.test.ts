import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { IndexedChainPart } from "$lib/components/agents/parts/types";
import {
  foldAssistantTranscript,
  isChainPart,
  projectItemPreview,
} from "@reintersect/database/agentTranscript";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { harnessChainItems } from "$lib/components/agents/harness/harnessItems";
import { isAppBuilderToolPart, proposalOf, readyPreviewOf } from "./appBuilderParts";
import { STORY_PREVIEW, STORY_PROPOSAL } from "./storyFixtures";

const HOST_TOOL_PARTS = [
  {
    type: "tool-ShowAppPreview",
    toolCallId: "toolu_preview",
    state: "output-available",
    input: { appId: STORY_PREVIEW.appId, versionId: STORY_PREVIEW.versionId },
    output: STORY_PREVIEW,
    providerExecuted: false,
  },
  {
    type: "tool-ProposeAppPublish",
    toolCallId: "toolu_publish",
    state: "output-available",
    input: { appId: STORY_PROPOSAL.appId, versionId: STORY_PROPOSAL.versionId },
    output: STORY_PROPOSAL,
    providerExecuted: false,
  },
] as unknown as ReadonlyArray<TranscriptPart>;

const indexed = (parts: ReadonlyArray<unknown>): ReadonlyArray<IndexedChainPart> =>
  Array.map(parts, (part, partIndex) => ({ part: part as IndexedChainPart["part"], partIndex }));

const persistedItems = (parts: ReadonlyArray<TranscriptPart>) =>
  indexed(Array.map(foldAssistantTranscript(parts).items, projectItemPreview));

const cardsOf = (items: ReadonlyArray<{ readonly part: { readonly type: string } }>) =>
  Array.map(items, ({ part }) => {
    if (!isAppBuilderToolPart(part)) return "hidden";

    return Option.isSome(readyPreviewOf(part)) || Option.isSome(proposalOf(part)) ? "card" : "line";
  });

describe("app builder steps in Claude Code and Codex turns", () => {
  it("keeps them in the chain", () => {
    expect(Array.map(HOST_TOOL_PARTS, isChainPart)).toEqual([true, true]);
  });

  it("keeps the live host tool parts as app builder steps with their cards", () => {
    expect(cardsOf(harnessChainItems(indexed(HOST_TOOL_PARTS), { live: true }))).toEqual([
      "card",
      "card",
    ]);
  });

  it("keeps the stored previews as app builder steps with their cards after a reload", () => {
    const previews = persistedItems(HOST_TOOL_PARTS);
    const projected = harnessChainItems(previews, { live: false });

    expect(Array.map(previews, ({ part }) => "hasDetail" in part && part.hasDetail)).toEqual([
      false,
      false,
    ]);
    expect(Array.map(projected, ({ part }) => part.type)).toEqual([
      "tool-ShowAppPreview",
      "tool-ProposeAppPublish",
    ]);
    expect(cardsOf(projected)).toEqual(["card", "card"]);
  });
});
