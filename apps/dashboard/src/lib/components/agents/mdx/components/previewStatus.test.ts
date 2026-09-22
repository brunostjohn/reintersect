import { describe, expect, it } from "vitest";
import { type PreviewRowView, previewPresentation } from "./previewStatus";

const activeRow: PreviewRowView = { state: "Active", sandbox: { state: "Running" } };

describe("previewPresentation", () => {
  it("keeps the plain link while the query has not resolved", () => {
    expect(previewPresentation({ row: undefined, loading: true })).toStrictEqual({
      kind: "link",
    });
  });

  it("prefers the plain link over absence while a resolved row is still loading", () => {
    expect(previewPresentation({ row: activeRow, loading: true })).toStrictEqual({
      kind: "link",
    });
  });

  it("marks an active preview on a running sandbox as live", () => {
    expect(previewPresentation({ row: activeRow, loading: false })).toStrictEqual({ kind: "live" });
  });

  it("reports absence once the query completed without a matching row", () => {
    expect(previewPresentation({ row: undefined, loading: false })).toStrictEqual({
      kind: "unavailable",
      message: "Preview not available",
    });
  });

  it("reports waiting while the server has not answered yet", () => {
    expect(
      previewPresentation({
        row: { state: "WaitingForServer", sandbox: { state: "Running" } },
        loading: false,
      }),
    ).toStrictEqual({ kind: "waiting", message: "Waiting for the server" });
  });

  it.each(["Stopped", "Stopping", "Expired"] as const)(
    "reports an idle sandbox in state %s",
    (state) => {
      expect(
        previewPresentation({
          row: { state: "Active", sandbox: { state } },
          loading: false,
        }),
      ).toStrictEqual({
        kind: "idle",
        message: "Sandbox idle, ask the agent to restart the preview",
      });
    },
  );

  it.each(["Stopped", "Unavailable"] as const)("reports an idle preview in state %s", (state) => {
    expect(
      previewPresentation({
        row: { state, sandbox: { state: "Running" } },
        loading: false,
      }),
    ).toStrictEqual({
      kind: "idle",
      message: "Sandbox idle, ask the agent to restart the preview",
    });
  });

  it("prefers the idle sandbox over the preview still waiting for its server", () => {
    expect(
      previewPresentation({
        row: { state: "WaitingForServer", sandbox: { state: "Expired" } },
        loading: false,
      }),
    ).toStrictEqual({
      kind: "idle",
      message: "Sandbox idle, ask the agent to restart the preview",
    });
  });

  it("keeps the plain link for an active preview on a provisioning sandbox", () => {
    expect(
      previewPresentation({
        row: { state: "Active", sandbox: { state: "Provisioning" } },
        loading: false,
      }),
    ).toStrictEqual({ kind: "link" });
  });
});
