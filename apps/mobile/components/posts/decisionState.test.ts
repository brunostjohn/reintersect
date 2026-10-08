/// <reference types="jest" />

import { deriveDecisionState, STALE_DECISION_RUN_MS, staleDelayFor } from "./decisionState";

const NOW = 1_000_000_000;

it("hides the panel with no decision and no run", () => {
  expect(deriveDecisionState({ decided: false, run: null, now: NOW }).phase).toBe("hidden");
});

it("hides the panel when the latest run was cancelled", () => {
  const run = { status: "superseded", updatedAt: NOW };
  expect(deriveDecisionState({ decided: false, run, now: NOW }).phase).toBe("hidden");
});

it("shows a fresh active run as running", () => {
  const state = deriveDecisionState({
    decided: false,
    run: { status: "extracting", updatedAt: NOW - 1000 },
    now: NOW,
  });
  expect(state).toMatchObject({ phase: "running", running: true, failed: false });
});

it("treats a stale active run as failed", () => {
  const state = deriveDecisionState({
    decided: false,
    run: { status: "composing", updatedAt: NOW - STALE_DECISION_RUN_MS - 1 },
    now: NOW,
  });
  expect(state).toMatchObject({ phase: "failed", running: false, failed: true });
});

it("separates insufficient agreement from a hard failure", () => {
  const insufficient = deriveDecisionState({
    decided: false,
    run: { status: "insufficient", updatedAt: NOW },
    now: NOW,
  });
  const failed = deriveDecisionState({
    decided: false,
    run: { status: "failed", updatedAt: NOW },
    now: NOW,
  });
  expect(insufficient).toMatchObject({ phase: "failed", insufficient: true });
  expect(failed).toMatchObject({ phase: "failed", insufficient: false });
});

it("docks an update in progress on a decided post", () => {
  const state = deriveDecisionState({
    decided: true,
    run: { status: "gathering", updatedAt: NOW },
    now: NOW,
  });
  expect(state).toMatchObject({ phase: "decided", updating: true, updateFailed: false });
});

it("hides the update status once the new decision is publishing", () => {
  const state = deriveDecisionState({
    decided: true,
    run: { status: "publishing", updatedAt: NOW },
    now: NOW,
  });
  expect(state.updating).toBe(false);
});

it("docks a failed update on a decided post", () => {
  const state = deriveDecisionState({
    decided: true,
    run: { status: "failed", updatedAt: NOW },
    now: NOW,
  });
  expect(state).toMatchObject({ phase: "decided", updateFailed: true });
});

it("schedules a re-check only for active runs that are not stale yet", () => {
  expect(staleDelayFor({ run: { status: "queued", updatedAt: NOW }, now: NOW })).toBe(
    STALE_DECISION_RUN_MS,
  );
  expect(staleDelayFor({ run: { status: "published", updatedAt: NOW }, now: NOW })).toBeNull();
  expect(
    staleDelayFor({ run: { status: "queued", updatedAt: NOW - STALE_DECISION_RUN_MS }, now: NOW }),
  ).toBeNull();
});
