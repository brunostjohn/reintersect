import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { IndexedChainPart } from "$lib/components/agents/parts/types";
import {
  foldAssistantTranscript,
  isChainPart,
  projectItemPreview,
} from "@reintersect/database/agentTranscript";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { harnessChainItems } from "$lib/components/agents/harness/harnessItems";
import { isIntegrationToolPart } from "./integrationToolParts";

const HOST_TOOL_PARTS = [
  {
    type: "tool-mcp_linear__create_issue",
    toolCallId: "toolu_mcp",
    state: "output-available",
    input: { title: "Fix login" },
    output: { status: "completed", isError: false, text: "Created ENG-12", truncated: false },
    providerExecuted: false,
  },
  {
    type: "tool-integration_action_acme-deploys_release_promote",
    toolCallId: "toolu_action",
    state: "output-available",
    input: { blockId: "block-1" },
    output: { status: "completed", blockId: "block-1", text: "Promoted" },
    providerExecuted: false,
  },
  {
    type: "tool-integration_insert_acme-deploys_release",
    toolCallId: "toolu_insert",
    state: "input-available",
    input: { props: { version: "4.2" } },
    providerExecuted: false,
  },
] as unknown as ReadonlyArray<TranscriptPart>;

const persistedItems = (parts: ReadonlyArray<TranscriptPart>): ReadonlyArray<IndexedChainPart> =>
  Array.map(foldAssistantTranscript(parts).items, (item, partIndex) => ({
    part: projectItemPreview(item) as IndexedChainPart["part"],
    partIndex,
  }));

describe("integration and MCP tool parts in Claude Code and Codex turns", () => {
  it("keeps them in the chain", () => {
    expect(Array.map(HOST_TOOL_PARTS, isChainPart)).toEqual([true, true, true]);
  });

  it("keeps the live host tool parts as integration steps", () => {
    const projected = harnessChainItems(
      Array.map(HOST_TOOL_PARTS, (part, partIndex) => ({
        part: part as IndexedChainPart["part"],
        partIndex,
      })),
      { live: true },
    );

    expect(Array.map(projected, ({ part }) => isIntegrationToolPart(part))).toEqual([
      true,
      true,
      true,
    ]);
  });

  it("keeps the stored previews as integration steps after a reload", () => {
    const previews = persistedItems(HOST_TOOL_PARTS);
    const projected = harnessChainItems(previews, { live: false });

    expect(Array.map(previews, ({ part }) => "hasDetail" in part)).toEqual([true, true, true]);
    expect(Array.map(projected, ({ part }) => part.type)).toEqual(
      Array.map(HOST_TOOL_PARTS, ({ type }) => type),
    );
    expect(Array.map(projected, ({ part }) => isIntegrationToolPart(part))).toEqual([
      true,
      true,
      true,
    ]);
  });
});
