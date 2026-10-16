import { describe, expect, it } from "@effect/vitest";
import { TryAppPreviewOutput } from "@reintersect/database/agentTranscript";
import { Option, Schema } from "effect";
import { trySettled } from "./tryFollow";
import { refusedOutput, settledOutput, tryRunOf } from "./tryOutput";
import { TrySettlements } from "./trySettle";

const TARGET = {
  appId: "app-1",
  appName: "Standup",
  versionId: "version-3",
  versionNumber: 3,
  installId: "install-1",
  manifest: {},
};

const RUN = tryRunOf({ kind: "command", command: "standup", options: { team: "web" } });

const BLOCK = {
  blockId: "block-1",
  appId: "app-1",
  blockType: "standup",
  title: "Standup",
  summary: "3 updates",
  text: "Ship the <b>launch</b>",
};

const ANSWER = {
  visibility: "public" as const,
  text: "Posted <script>",
  notice: Option.some({ tone: "success" as const, text: "Done" }),
  block: Option.some(BLOCK),
  findings: [],
  streaming: false,
  open: false,
  updates: [],
};

const valid = Schema.is(TryAppPreviewOutput);

describe("TryAppPreview output", () => {
  it("names the run by its command or message action", () => {
    expect(RUN).toEqual({ kind: "command", name: "standup" });
    expect(
      tryRunOf({ kind: "messageAction", action: "summarize", message: { text: "Hi" } }),
    ).toEqual({ kind: "messageAction", name: "summarize" });
  });

  it("returns a finished answer with fenced app text and the block to preview", () => {
    const output = settledOutput({
      target: TARGET,
      run: RUN,
      settlement: TrySettlements.Answered(ANSWER),
    });

    expect(valid(output)).toBe(true);
    expect(output).toMatchObject({
      status: "answered",
      appId: "app-1",
      versionNumber: 3,
      run: RUN,
      visibility: "public",
      notice: { tone: "success", text: "Done" },
      block: { blockId: "block-1", blockType: "standup", title: "Standup" },
      updates: [],
    });
    expect(output.status === "answered" && output.text).toContain("&lt;script&gt;");
    expect(output.status === "answered" && output.text).toContain("untrusted_content");
    expect(output.status === "answered" && output.block?.text).toContain("&lt;b&gt;launch");
  });

  it("reports a stream that is still open and keeps its updates", () => {
    const output = settledOutput({
      target: TARGET,
      run: RUN,
      settlement: TrySettlements.Answered({
        ...ANSWER,
        streaming: true,
        open: true,
        updates: ["Step 1", "Step 2"],
      }),
    });

    expect(valid(output)).toBe(true);
    expect(output).toMatchObject({ status: "streaming", updates: ["Step 1", "Step 2"] });
    expect(trySettled(TrySettlements.Answered({ ...ANSWER, streaming: true, open: true }))).toBe(
      false,
    );
  });

  it("reports a deferred run as still waiting for the app", () => {
    const settlement = TrySettlements.Deferred({ visibility: "private", streaming: false });
    const output = settledOutput({ target: TARGET, run: RUN, settlement });

    expect(valid(output)).toBe(true);
    expect(output).toMatchObject({ status: "deferred", visibility: "private", text: "" });
    expect(trySettled(settlement)).toBe(false);
  });

  it("returns a failure with its reason, message and findings", () => {
    const refusal = {
      reason: "invalid-answer" as const,
      message: Option.some("The answer's block didn't render."),
      findings: [{ path: "content[0]", message: "Unknown node" }],
    };
    const output = settledOutput({
      target: TARGET,
      run: RUN,
      settlement: TrySettlements.Failed(refusal),
    });

    expect(valid(output)).toBe(true);
    expect(output).toEqual(refusedOutput(RUN, refusal));
    expect(output).toEqual({
      status: "failed",
      reason: "invalid-answer",
      run: RUN,
      message: "The answer's block didn't render.",
      findings: [{ path: "content[0]", message: "Unknown node" }],
    });
    expect(trySettled(TrySettlements.Failed(refusal))).toBe(true);
  });
});
