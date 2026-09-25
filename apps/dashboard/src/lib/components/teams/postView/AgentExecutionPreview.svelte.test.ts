import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, expect, test, vi } from "vitest";
import AgentExecutionPreviewStoryProvider from "./AgentExecutionPreviewStoryProvider.svelte";

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

afterEach(cleanup);

test("shows the run status, duration, model, and response in the preview", async () => {
  render(AgentExecutionPreviewStoryProvider);

  expect(await screen.findByText("Finished")).toBeTruthy();
  expect(screen.getByText("21s")).toBeTruthy();
  expect(screen.getByText("Opus 5.5")).toBeTruthy();
  expect(screen.getByText("Agent", { exact: true })).toBeTruthy();
  expect(screen.getByText("Execute", { exact: true })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Retro: Friday’s Zero sync outage" })).toBeTruthy();
  expect(screen.getByText(/Created the replication-lag alarm task/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open conversation" }).getAttribute("href")).toBe(
    "/agents/agentpreviewstory",
  );
});

test.each([
  ["loading", "Loading agent preview"],
  ["error", "Agent preview unavailable"],
  ["empty", "Conversation unavailable"],
] as const)("handles a %s preview without showing run details", async (state, label) => {
  render(AgentExecutionPreviewStoryProvider, { state });

  if (state === "loading") {
    expect(await screen.findByRole("status", { name: label })).toBeTruthy();
  } else {
    expect(await screen.findByText(label)).toBeTruthy();
  }
  expect(screen.queryByRole("link", { name: "Open conversation" })).toBeNull();
});

test("shows the final outcome instead of a stale progress message", async () => {
  render(AgentExecutionPreviewStoryProvider, { state: "failed" });

  expect(await screen.findByText("Failed")).toBeTruthy();
  expect(screen.getByText("Linear could not authenticate either connection.")).toBeTruthy();
  expect(screen.queryByText("Trying the personal connection.")).toBeNull();
});
