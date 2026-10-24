import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { DEFAULT_TASK_ROUTES } from "#circleChat/route/config";
import { promiseDryRun, renderPromiseDryRun } from "#evals/structuring/promise/dryRun";
import { promiseExamples } from "#evals/structuring/promise/examples";

const ROUTE = DEFAULT_TASK_ROUTES.promise;

describe("promise dry-run", () => {
  const rows = promiseDryRun(ROUTE);

  it("counts examples and model calls for the tuning and held-out sets without a model", () => {
    expect(Array.map(rows, ({ set, examples }) => [set, examples])).toEqual([
      ["tuning", promiseExamples("tuning").length],
      ["heldout", promiseExamples("heldout").length],
    ]);
    expect(
      Array.filter(
        rows,
        ({ examples, modelCalls, targets }) =>
          !(modelCalls > 0 && modelCalls < examples && targets >= modelCalls),
      ),
    ).toEqual([]);
  });

  it("counts the examples with a stored promise and the labelled changes", () => {
    expect(Array.map(rows, ({ storedExamples, changes }) => [storedExamples, changes])).toEqual([
      [38, 42],
      [18, 18],
    ]);
  });

  it("splits the labelled changes into the ones the prefilter shows the model and the ones it never sends, and names those", () => {
    const text = Array.join(renderPromiseDryRun(ROUTE, rows), "\n");
    const unreachable = Array.flatMap(rows, ({ unreachableChanges }) => unreachableChanges);

    expect(
      Array.filter(
        rows,
        ({ changes, changesShown, unreachableChanges }) =>
          changesShown + unreachableChanges.length !== changes,
      ),
    ).toEqual([]);
    expect(text).toContain("changes shown to the model");
    expect(Array.filter(unreachable, (label) => !text.includes(label))).toEqual([]);
    expect(text.includes("every labelled change reaches the model")).toBe(unreachable.length === 0);
  });

  it("estimates input tokens from the production prompts and shows which promises reach the model", () => {
    expect(
      Array.filter(
        rows,
        ({ inputTokens, outputTokens, modelCalls, promises, promisesShown }) =>
          !(
            inputTokens > 100 * modelCalls &&
            outputTokens > 0 &&
            promisesShown > 0 &&
            promisesShown <= promises
          ),
      ),
    ).toEqual([]);
  });

  it("says how the estimate is made and that no model ran", () => {
    const lines = renderPromiseDryRun(ROUTE, rows);
    const text = Array.join(lines, "\n");

    expect(lines[0]).toContain(ROUTE.model);
    expect(text).toContain("with a stored promise");
    expect(text).toContain("prompt characters / 4");
    expect(text).toContain("no model was called");
    expect(text).toContain("tuning");
    expect(text).toContain("heldout");
  });
});
