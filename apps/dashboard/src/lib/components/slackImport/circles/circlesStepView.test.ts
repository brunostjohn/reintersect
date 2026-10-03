import { describe, expect, it } from "vitest";
import { circlesStepView, showsWorkbench } from "./circlesStepView";

const row = (
  overrides: Partial<NonNullable<Parameters<typeof circlesStepView>[0]["row"]>> = {},
) => ({
  proposalStatus: "completed" as const,
  circlesStatus: "idle" as const,
  failureCode: null,
  ...overrides,
});

describe("circlesStepView", () => {
  it("is proposing until the proposal settles", () => {
    expect(circlesStepView({ row: undefined, reviewing: false, channels: 0 })).toBe("proposing");
    expect(
      circlesStepView({ row: row({ proposalStatus: "running" }), reviewing: false, channels: 9 }),
    ).toBe("proposing");
  });

  it("reviews a settled proposal that has channels", () => {
    expect(circlesStepView({ row: row(), reviewing: false, channels: 9 })).toBe("reviewing");
    expect(circlesStepView({ row: row(), reviewing: false, channels: 0 })).toBe("empty");
  });

  it("asks to reconnect when the search scope is missing", () => {
    expect(
      circlesStepView({
        row: row({ proposalStatus: "failed", failureCode: "slackScopeMissing" }),
        reviewing: false,
        channels: 9,
      }),
    ).toBe("reconnect");
  });

  it("reports any other proposal failure", () => {
    expect(
      circlesStepView({
        row: row({ proposalStatus: "failed", failureCode: "internal" }),
        reviewing: false,
        channels: 9,
      }),
    ).toBe("proposalFailed");
  });

  it("follows circle creation once the circles are confirmed", () => {
    expect(
      circlesStepView({ row: row({ circlesStatus: "running" }), reviewing: true, channels: 9 }),
    ).toBe("creating");
    expect(
      circlesStepView({ row: row({ circlesStatus: "failed" }), reviewing: true, channels: 9 }),
    ).toBe("creationFailed");
    expect(
      circlesStepView({ row: row({ circlesStatus: "completed" }), reviewing: true, channels: 9 }),
    ).toBe("created");
  });

  it("shows the workbench only while reviewing or once created", () => {
    expect(showsWorkbench("reviewing")).toBe(true);
    expect(showsWorkbench("created")).toBe(true);
    expect(showsWorkbench("proposing")).toBe(false);
    expect(showsWorkbench("reconnect")).toBe(false);
    expect(showsWorkbench("creating")).toBe(false);
  });
});
