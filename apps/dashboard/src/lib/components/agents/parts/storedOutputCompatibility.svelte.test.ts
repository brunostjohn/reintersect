import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { ToolMetadataEntry } from "./activity";
import type { IndexedViewChainPart, PartByType, ViewChainPart } from "./types";
import { isStoredToolOutput, projectItemPreview } from "@reintersect/database/agentTranscript";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { getChainToolSlugs } from "$lib/components/agents/messages/chainFacts";
import { getRunFacts, getRunningLine } from "$lib/components/teams/postView/agentRuns/runActivity";
import { getMultiExecuteActivity, getMultiExecuteToolSlugs } from "./multiExecuteActivity";
import { reducedDetailPart, STORED_OUTPUT_PARTS } from "./storedOutputFixtures";
import { getWebSearchCalls } from "./webSearchSources";

type MultiExecutePart = PartByType<"tool-ExecuteConnectorTools">;

const ENTRIES: ToolMetadataEntry[] = [
  {
    toolSlug: "COMPOSIO_SEARCH_WEB",
    metadata: { toolkitSlug: "composio_search", name: "Composio Search" },
  },
  { toolSlug: "LINEAR_LIST_ISSUES", metadata: { toolkitSlug: "linear", name: "Linear" } },
  { toolSlug: "GMAIL_SEND_EMAIL", metadata: { toolkitSlug: "gmail", name: "Gmail" } },
];

const PROVIDERS = Array.filterMap(ENTRIES, ({ metadata }) => Option.fromNullable(metadata));

const SHAPES = [
  { shape: "a connector summary", full: STORED_OUTPUT_PARTS.nativeConnector },
  { shape: "an output preview", full: STORED_OUTPUT_PARTS.failedConnector },
];

const asMultiExecute = (part: unknown) => part as MultiExecutePart;

const indexed = (part: unknown): IndexedViewChainPart[] => [
  { part: part as ViewChainPart, partIndex: 1 },
];

const message = (part: unknown) =>
  ({
    id: "assistant-1",
    role: "assistant",
    parts: [{ type: "step-start" }, part],
  }) as unknown as AgentUIMessage;

const itemPreview = (part: unknown) =>
  projectItemPreview({
    partIndex: 1,
    stepIndex: 0,
    segmentAnchor: 0,
    hidden: false,
    part: part as TranscriptPart,
  });

const runFacts = (part: unknown) =>
  getRunFacts({ message: message(part), summary: undefined, conversationType: "reintersect" });

const runningLine = (part: unknown) =>
  getRunningLine({
    message: message(part),
    summary: undefined,
    conversationType: "reintersect",
    entries: ENTRIES,
    metadataReady: true,
  });

describe.each(SHAPES)("preview-tier helpers reading $shape", ({ full }) => {
  const reduced = reducedDetailPart(full);

  it("reads a detail that carries the stored-output marker", () => {
    expect(isStoredToolOutput(asMultiExecute(reduced).output)).toBe(true);
    expect(isStoredToolOutput(asMultiExecute(full).output)).toBe(false);
  });

  it("names the same tools and activity in multiExecuteActivity", () => {
    const slugs = getMultiExecuteToolSlugs(asMultiExecute(reduced));

    expect(slugs).toEqual(getMultiExecuteToolSlugs(asMultiExecute(full)));
    expect(
      getMultiExecuteActivity({
        state: asMultiExecute(reduced).state,
        totalCalls: slugs.length,
        providers: PROVIDERS,
        metadataReady: true,
      }),
    ).toEqual(
      getMultiExecuteActivity({
        state: asMultiExecute(full).state,
        totalCalls: slugs.length,
        providers: PROVIDERS,
        metadataReady: true,
      }),
    );
  });

  it("finds the same searches and sources in webSearchSources", () => {
    expect(getWebSearchCalls(asMultiExecute(reduced), ENTRIES)).toEqual(
      getWebSearchCalls(asMultiExecute(full), ENTRIES),
    );
  });

  it("counts the same tool calls in chainFacts", () => {
    expect(getChainToolSlugs(indexed(reduced))).toEqual(getChainToolSlugs(indexed(full)));
  });

  it("reports the same facts and line in runActivity", () => {
    expect(runFacts(reduced)).toEqual(runFacts(full));
    expect(runningLine(reduced)).toEqual(runningLine(full));
  });

  it("projects the same item preview", () => {
    expect(itemPreview(reduced)).toEqual(itemPreview(full));
  });
});

describe("a stored connector summary", () => {
  it("keeps every web search source the preview tier shows", () => {
    const calls = getWebSearchCalls(
      asMultiExecute(reducedDetailPart(STORED_OUTPUT_PARTS.nativeConnector)),
      ENTRIES,
    );

    expect(calls).toHaveLength(1);
    expect(calls[0]?.query).toBe("effect schema decode unknown");
    expect(calls[0]?.sources.map(({ hostname }) => hostname)).toEqual([
      "effect.website",
      "github.com",
    ]);
  });
});
