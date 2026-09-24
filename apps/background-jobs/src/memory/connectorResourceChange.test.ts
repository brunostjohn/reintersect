import { describe, expect, it } from "vitest";
import { connectorResourceTerminal } from "#memory/connectorResourceChange";

const PAST = "2020-01-01T00:00:00.000Z";

const FUTURE = "2099-01-01T00:00:00.000Z";

describe("connectorResourceTerminal", () => {
  it.each([
    {
      name: "a merged pull request",
      details: { _tag: "github", kind: "pull_request", merged: true },
      state: "merged",
      terminal: true,
    },
    {
      name: "a closed pull request",
      details: { _tag: "github", kind: "pull_request" },
      state: "closed",
      terminal: true,
    },
    {
      name: "an open pull request",
      details: { _tag: "github", kind: "pull_request", draft: true },
      state: "open",
      terminal: false,
    },
    {
      name: "a pull request row written before the kind existed",
      details: { _tag: "github", merged: true },
      state: null,
      terminal: true,
    },
    {
      name: "an archived repository",
      details: { _tag: "github", kind: "repository", archived: true },
      state: null,
      terminal: true,
    },
    {
      name: "a live repository",
      details: { _tag: "github", kind: "repository" },
      state: "active",
      terminal: false,
    },
    {
      name: "a disabled workflow",
      details: { _tag: "github", kind: "workflow" },
      state: "disabled_manually",
      terminal: false,
    },
    {
      name: "a finished run",
      details: { _tag: "github", kind: "run", status: "completed", conclusion: "failure" },
      state: "failure",
      terminal: true,
    },
    {
      name: "a running run",
      details: { _tag: "github", kind: "run", status: "in_progress" },
      state: "in_progress",
      terminal: false,
    },
    {
      name: "a finished job",
      details: { _tag: "github", kind: "job", status: "completed", conclusion: "success" },
      state: "success",
      terminal: true,
    },
    {
      name: "a queued job",
      details: { _tag: "github", kind: "job", status: "queued" },
      state: null,
      terminal: false,
    },
    {
      name: "a completed Linear issue",
      details: { _tag: "linear", stateType: "completed" },
      state: "Done",
      terminal: true,
    },
    {
      name: "a canceled Linear issue",
      details: { _tag: "linear", kind: "issue", stateType: "canceled" },
      state: "Canceled",
      terminal: true,
    },
    {
      name: "a started Linear issue",
      details: { _tag: "linear", stateType: "started" },
      state: "In Progress",
      terminal: false,
    },
    {
      name: "a Linear issue whose state type is missing",
      details: { _tag: "linear" },
      state: "Done",
      terminal: true,
    },
    {
      name: "a completed project",
      details: { _tag: "linear", kind: "project" },
      state: "Completed",
      terminal: true,
    },
    {
      name: "a live project",
      details: { _tag: "linear", kind: "project" },
      state: "In Progress",
      terminal: false,
    },
    {
      name: "a cycle that has ended",
      details: { _tag: "linear", kind: "cycle", startsAt: PAST, endsAt: PAST },
      state: null,
      terminal: true,
    },
    {
      name: "a cycle that is running",
      details: { _tag: "linear", kind: "cycle", startsAt: PAST, endsAt: FUTURE },
      state: null,
      terminal: false,
    },
    {
      name: "a comment",
      details: { _tag: "linear", kind: "comment", commentId: "comment_1" },
      state: null,
      terminal: false,
    },
    {
      name: "a meeting note",
      details: { _tag: "granola", folderIds: [] },
      state: null,
      terminal: false,
    },
    {
      name: "a row whose details do not decode",
      details: { _tag: "unknown" },
      state: "merged",
      terminal: true,
    },
  ])("reads $name as terminal $terminal", ({ details, state, terminal }) => {
    expect(connectorResourceTerminal({ details, state })).toBe(terminal);
  });
});
