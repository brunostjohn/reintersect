import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { addMcpServerProblemOf, toolsNoticeOf } from "./mcpServerFailures";

const envelope = (failure: Record<string, unknown>) => ({ _tag: "EffectQueryFailure", failure });

describe("addMcpServerProblemOf", () => {
  it("points a duplicate at the server that already exists", () => {
    expect(
      addMcpServerProblemOf(
        envelope({ _tag: "McpConnectorDuplicateError", connectorId: "connector-1" }),
      ),
    ).toStrictEqual({
      _tag: "duplicate",
      connectorId: "connector-1",
      line: "This server is already added.",
    });
  });

  it("asks for an OAuth client when the server refuses registration", () => {
    expect(
      addMcpServerProblemOf(envelope({ _tag: "McpOAuthRegistrationError", reason: "Unsupported" })),
    ).toMatchObject({ _tag: "needsClient" });
  });

  it("explains discovery failures in plain words", () => {
    expect(
      addMcpServerProblemOf(envelope({ _tag: "McpOAuthDiscoveryError", reason: "BlockedAddress" })),
    ).toStrictEqual({
      _tag: "other",
      line: "That address points to a private network, so Reintersect can't reach it.",
    });
  });

  it("falls back to a retry line for anything else", () => {
    expect(addMcpServerProblemOf(new Error("boom"))).toStrictEqual({
      _tag: "other",
      line: "Couldn't add the server. Try again.",
    });
  });
});

describe("toolsNoticeOf", () => {
  it("turns stale and newly destructive snapshots into notices", () => {
    expect(
      toolsNoticeOf(envelope({ _tag: "McpConnectorSnapshotChangedError", connectorId: "c" })),
    ).toStrictEqual(Option.some("changed"));
    expect(
      toolsNoticeOf(
        envelope({ _tag: "McpConnectorApprovalNotAllowedError", connectorId: "c", tools: ["x"] }),
      ),
    ).toStrictEqual(Option.some("destructive"));
  });

  it("leaves other failures to the error toast", () => {
    expect(toolsNoticeOf(envelope({ _tag: "DbError", message: "down" }))).toStrictEqual(
      Option.none(),
    );
    expect(toolsNoticeOf(new Error("boom"))).toStrictEqual(Option.none());
  });
});
