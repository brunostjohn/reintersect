import type { PromiseCase } from "#evals/structuring/promise/types";
import { HELDOUT_COMMITMENTS } from "#evals/structuring/promise/heldout/commitments";
import { HELDOUT_DEFLECTIONS } from "#evals/structuring/promise/heldout/deflections";
import { HELDOUT_GROUPS } from "#evals/structuring/promise/heldout/groups";
import { HELDOUT_INFORMAL } from "#evals/structuring/promise/heldout/informal";
import { HELDOUT_QUIET_CHANGE } from "#evals/structuring/promise/heldout/quietChange";
import { HELDOUT_QUIPS } from "#evals/structuring/promise/heldout/quips";
import { HELDOUT_RELEASE } from "#evals/structuring/promise/heldout/release";
import { HELDOUT_REPLIES } from "#evals/structuring/promise/heldout/replies";
import { HELDOUT_STORED_CHANGE } from "#evals/structuring/promise/heldout/storedChange";
import { HELDOUT_TALK } from "#evals/structuring/promise/heldout/talk";

export const HELDOUT_CASES: ReadonlyArray<PromiseCase> = [
  ...HELDOUT_COMMITMENTS,
  ...HELDOUT_REPLIES,
  ...HELDOUT_DEFLECTIONS,
  ...HELDOUT_TALK,
  ...HELDOUT_QUIPS,
  ...HELDOUT_GROUPS,
  ...HELDOUT_RELEASE,
  ...HELDOUT_STORED_CHANGE,
  ...HELDOUT_QUIET_CHANGE,
  ...HELDOUT_INFORMAL,
];
