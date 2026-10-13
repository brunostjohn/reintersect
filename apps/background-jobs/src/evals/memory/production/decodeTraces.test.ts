import type {
  ProductionTraceMetadata,
  ProductionTracePayload,
} from "#evals/memory/production/types";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { decodeProductionTraces } from "#evals/memory/production/decodeTraces";

const payloadFor = (owner: string, workspace = "Acme") =>
  JSON.stringify({
    mode: { personalExtraction: false, sourceKind: "coding_session" },
    currentDate: "2026-10-01",
    workspace: { name: workspace, profile: null },
    people: [{ handle: "m1", name: owner, isOwner: true }],
    peopleProfiles: [],
    members: [],
    circles: [],
    repositories: [],
    existingMemories: [],
    priorMessages: [],
    newMessages: [],
  });

const meta = (traceId: string): ProductionTraceMetadata => ({
  traceId,
  atMs: 0,
  sourceKind: "coding_session",
  model: "openai/gpt-5.6-terra",
  promptVersion: "v1",
  costUsd: 0.01,
  inputTokens: 100,
  outputTokens: 10,
  isError: false,
});

interface PayloadOptions {
  readonly hasMemories?: boolean;
  readonly workspace?: string;
}

const payload = (
  traceId: string,
  owner: string,
  { hasMemories = true, workspace = "Acme" }: PayloadOptions = {},
): ProductionTracePayload => ({
  traceId,
  framingAt: 50,
  payload: payloadFor(owner, workspace),
  memoryCount: 2,
  hasMemories,
});

const metadata = [meta("kept"), meta("other"), meta("absent"), meta("unlabelled")];

const payloads = [
  payload("kept", "Ada Owner"),
  payload("other", "Bo Other"),
  payload("unlabelled", "Ada Owner", { hasMemories: false }),
];

const WORKSPACES = ["Acme"];

describe("decodeProductionTraces", () => {
  it("keeps every owner when no filter is set and counts missing and unlabelled traces", () => {
    const decoded = decodeProductionTraces({
      metadata,
      owner: null,
      payloads,
      workspaces: WORKSPACES,
    });

    expect(Array.map(decoded.traces, ({ traceId }) => traceId)).toStrictEqual(["kept", "other"]);
    expect(decoded.missingContent).toBe(1);
    expect(Array.map(decoded.undecoded, ({ traceId }) => traceId)).toStrictEqual(["unlabelled"]);
    expect(decoded.traces[0]?.memoryCount).toBe(2);
    expect(decoded.traces[0]?.staticPromptChars).toBe(49);
  });

  it("excludes traces whose owner is not the requested one and counts them", () => {
    const decoded = decodeProductionTraces({
      metadata,
      owner: "Ada Owner",
      payloads,
      workspaces: WORKSPACES,
    });

    expect(Array.map(decoded.traces, ({ traceId }) => traceId)).toStrictEqual(["kept"]);
    expect(decoded.ownerExcluded).toBe(1);
  });

  it("drops traces from workspaces outside the requested ones before anything else sees them", () => {
    const decoded = decodeProductionTraces({
      metadata: [meta("acme"), meta("globex"), meta("initech")],
      owner: null,
      payloads: [
        payload("acme", "Ada Owner"),
        payload("globex", "Gil Owner", { workspace: "Globex" }),
        payload("initech", "Ina Owner", { workspace: "Initech" }),
      ],
      workspaces: ["Acme", "Initech"],
    });

    expect(Array.map(decoded.traces, ({ traceId }) => traceId)).toStrictEqual(["acme", "initech"]);
    expect(decoded.workspaceExcluded).toBe(1);
    expect(decoded.ownerExcluded).toBe(0);
  });
});
