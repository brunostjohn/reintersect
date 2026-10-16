import type { NumberDisplay } from "./attrs";
import { describe, expect, it } from "vitest";
import { formatBlockNumber } from "#isomorphic/blockUiView/number.ts";
import {
  APPROVAL_TREE,
  actionButton,
  actions,
  BLOCK_UI_NODE_FIXTURES,
  block,
  GITHUB_PR_TREE,
  line,
  node,
  POLL_TREE,
  text,
} from "./__fixtures__";
import { collectActionRefs } from "./actionRefs.ts";
import { durationText } from "./nodes";
import { blockUiText } from "./projection.ts";

const shown = (value: number, display: NumberDisplay = {}) =>
  formatBlockNumber({ ...display, value, density: "full", hydrated: false }).text;

const signed = (value: number, display: NumberDisplay = {}) =>
  formatBlockNumber({ ...display, value, density: "full", signed: true, hydrated: false }).text;

describe("blockUiText", () => {
  it("projects a GitHub pull request", () => {
    expect(blockUiText(GITHUB_PR_TREE)).toBe(
      [
        "Pull request Review tab with line comments #1944 Status: Open (Running)",
        "Bruno · `feat/review-tab` into `dev` · +1,204 −310",
        "Reviewers: Ada, Grace",
        "Labels: agents ui",
        "Checks (3):",
        "Typecheck (Succeeded)",
        "Unit tests (Failed): 2 failed",
        "E2E (Skipped)",
        "Files:",
        "Changed files",
        "| Path | Added | Removed |",
        "| --- | --- | --- |",
        "| apps/dashboard/src/review.svelte | 420 | 12 |",
        "| packages/zero/src/queries/review.ts | 88 | 0 |",
        "[Approve] [Open on GitHub](https://github.com/acme/app/pull/1944) More: [Close pull request] [Copy branch]",
      ].join("\n"),
    );
  });

  it("projects a poll without tallies and leaves out the creator's zone", () => {
    expect(blockUiText(POLL_TREE)).toBe(
      [
        "Where should the offsite be?",
        "Venue:",
        "- Lisbon",
        "- Dublin",
        "- Berlin",
        "Closes 2026-10-10T17:00:00Z",
      ].join("\n"),
    );
  });

  it("projects a poll with host tallies, counting missing values as zero", () => {
    expect(
      blockUiText(POLL_TREE, {
        viewerless: true,
        tallies: { "i:venue": { lisbon: 4, dublin: 3 } },
      }),
    ).toBe(
      [
        "Where should the offsite be?",
        "Venue:",
        "- Lisbon (4)",
        "- Dublin (3)",
        "- Berlin (0)",
        "Closes 2026-10-10T17:00:00Z",
      ].join("\n"),
    );
  });

  it("projects an approval with numbers derived from the metrics and progress", () => {
    expect(blockUiText(APPROVAL_TREE)).toBe(
      [
        "Deploy api v2.4.0 to production Awaiting approval",
        `Error rate: ${shown(0.002, { format: "percent" })} (${signed(-0.001, { format: "percent" })})`,
        `p95 latency: ${shown(180, { unit: "ms" })}`,
        `Canary: ${shown(0.25, { format: "percent" })}`,
        "Change freeze starts Friday",
        "Approve before Thursday 18:00.",
        "Reject with a reason",
        "Reason:",
        "[Reject deploy]",
        "[Approve] [Reject]",
      ].join("\n"),
    );
  });

  it("derives metric text from the number, its format and its delta", () => {
    expect(blockUiText(BLOCK_UI_NODE_FIXTURES.metrics)).toBe(
      [
        `Latency: ${shown(120, { unit: "ms" })} (${signed(-0.08, { format: "percent" })})`,
        `Errors: ${shown(3)}`,
        `Spend: ${shown(1200, { format: "currency", currency: "USD" })} (${signed(150, {
          format: "currency",
          currency: "USD",
        })})`,
      ].join("\n"),
    );
  });

  it("derives progress text from the value, max and unit", () => {
    expect(blockUiText(BLOCK_UI_NODE_FIXTURES.progress)).toBe(
      [
        `Rollout: ${shown(40)} of ${shown(50)} hosts (${shown(0.8, { format: "percent" })})`,
        `Progress: ${shown(0.25, { format: "percent" })}`,
      ].join("\n"),
    );
  });

  it("speaks a status with its state", () => {
    expect(
      blockUiText(
        block(
          line("States"),
          node("uiText", undefined, [node("uiStatus", { state: "failure" })]),
          node("uiText", undefined, [node("uiStatus", { state: "done", label: "Shipped" })]),
          node("uiText", undefined, [node("uiStatus", { state: "running", label: "running" })]),
        ),
      ),
    ).toBe(["States", "Status: Failed", "Status: Shipped (Done)", "Status: Running"].join("\n"));
  });

  it("projects tables and charts as small data tables", () => {
    expect(blockUiText(BLOCK_UI_NODE_FIXTURES.table)).toBe(
      [
        "Deploys",
        "| Service | Duration | Cost | Status | Owner | At | Tier | Logs |",
        "| --- | --- | --- | --- | --- | --- | --- | --- |",
        "| api \\| edge | 42s | €12.50 | Live | Ada Lovelace | 2026-10-04T08:00:00Z | Tier 1 | [Logs](https://example.com/logs/api) |",
        "| web |  |  | Queued |  |  |  |  |",
      ].join("\n"),
    );
    expect(blockUiText(BLOCK_UI_NODE_FIXTURES.chart)).toBe(
      [
        "Deploys per day",
        "| Label | Prod | Staging |",
        "| --- | --- | --- |",
        "| Mon | 4 deploys | 9 deploys |",
        "| Tue | 6 deploys | 11 deploys |",
      ].join("\n"),
    );
    expect(blockUiText(BLOCK_UI_NODE_FIXTURES.chart)).not.toContain("\u202F");
  });

  it("projects prose as markdown", () => {
    expect(blockUiText(BLOCK_UI_NODE_FIXTURES.prose)).toMatchInlineSnapshot(`
      "## Release notes
      Read the [guide](https://example.com/guide).
      - First
        - Nested
      - Second
      3. Third
      > Quoted
      \`\`\`
      const a = 1;
      \`\`\`"
    `);
  });

  it("projects form fields and integration results", () => {
    expect(blockUiText(BLOCK_UI_NODE_FIXTURES.form)).toMatchInlineSnapshot(`
      "Reason:
      When: 2026-10-05T10:00:00Z
      Environment: Production
      [x] Notify the team
      [Schedule]"
    `);
    expect(blockUiText(BLOCK_UI_NODE_FIXTURES.sharedChoiceGroup)).toMatchInlineSnapshot(`
      "Priority:
      - High (3)
      - Low (1)"
    `);
  });

  it("leaves out nodes limited to an audience, including single zone buttons", () => {
    expect(
      blockUiText(
        block(
          line("Everyone"),
          node("uiText", { audience: { kind: "creator" } }, [text("Creator only")]),
          actions(
            actionButton("Open", "a0"),
            actionButton("Merge", "a1", { audience: { kind: "roles", roles: ["admin"] } }),
          ),
        ),
      ),
    ).toBe("Everyone\n[Open]");
  });

  it("formats durations as the two largest units", () => {
    expect([0, 999, 59_000, 3_723_000, 90_061_000].map(durationText)).toEqual([
      "0s",
      "999ms",
      "59s",
      "1h 2m",
      "1d 1h",
    ]);
  });
});

describe("collectActionRefs", () => {
  it("lists every action ref once in document order", () => {
    expect(collectActionRefs(GITHUB_PR_TREE)).toEqual(["a0", "a1"]);
    expect(collectActionRefs(APPROVAL_TREE)).toEqual(["a1", "a0"]);
    expect(collectActionRefs(BLOCK_UI_NODE_FIXTURES.table)).toEqual(["a5"]);
    expect(collectActionRefs(BLOCK_UI_NODE_FIXTURES.searchSelect)).toEqual(["a3", "a4"]);
    expect(collectActionRefs(BLOCK_UI_NODE_FIXTURES.choiceGroup)).toEqual(["a0"]);
    expect(
      collectActionRefs(
        block(
          node("uiToggle", { input: "i:t", label: "T", scope: "viewer", onChange: { ref: "a0" } }),
          actions(actionButton("A", "a2"), actionButton("B", "a2")),
        ),
      ),
    ).toEqual(["a0", "a2"]);
  });
});
