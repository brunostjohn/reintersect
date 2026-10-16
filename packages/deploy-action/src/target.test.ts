import type { PreviewMode, WorkflowContext } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Option } from "effect";
import { ProductionDeployNotAllowedError } from "./errors";
import { describeManualPreview } from "./report";
import { resolveDeployTarget } from "./target";
import { fakeToolkit } from "./testFixtures";

const resolveIn = (preview: PreviewMode, context: Partial<WorkflowContext> = {}) => {
  const toolkit = fakeToolkit({ context });

  return resolveDeployTarget(preview).pipe(
    Effect.exit,
    Effect.map((exit) => ({ exit, notices: toolkit.record.annotations })),
    Effect.provide(toolkit.layer),
  );
};

describe("resolveDeployTarget", () => {
  it.effect.each([
    ["push to the default branch", { eventName: "push", ref: "refs/heads/main" }, "production"],
    ["tag push", { eventName: "push", ref: "refs/tags/v1.2.0" }, "production"],
    [
      "manual run on the default branch",
      { eventName: "workflow_dispatch", ref: "refs/heads/main" },
      "production",
    ],
    [
      "manual run on a tag",
      { eventName: "workflow_dispatch", ref: "refs/tags/v1.2.0" },
      "production",
    ],
    [
      "manual run on another branch",
      { eventName: "workflow_dispatch", ref: "refs/heads/feature" },
      "preview",
    ],
    ["push to another branch", { eventName: "push", ref: "refs/heads/feature" }, "preview"],
    ["pull request", { eventName: "pull_request", ref: "refs/pull/7/merge" }, "preview"],
    [
      "pull request target",
      { eventName: "pull_request_target", ref: "refs/heads/main" },
      "preview",
    ],
    ["workflow run", { eventName: "workflow_run", ref: "refs/heads/main" }, "preview"],
    ["issue comment", { eventName: "issue_comment", ref: "refs/heads/main" }, "preview"],
    [
      "merge queue",
      { eventName: "merge_group", ref: "refs/heads/gh-readonly-queue/main/x" },
      "preview",
    ],
    ["schedule", { eventName: "schedule", ref: "refs/heads/main" }, "preview"],
    ["release", { eventName: "release", ref: "refs/tags/v1.2.0" }, "preview"],
  ] as const)("auto deploys a %s to the expected target", ([, context, expected]) =>
    Effect.gen(function* () {
      const { exit } = yield* resolveIn("auto", context);

      expect(exit).toEqual(Exit.succeed(expected));
    }),
  );

  it.effect("explains why a manual run on another branch deploys a preview", () =>
    Effect.gen(function* () {
      const manual = yield* resolveIn("auto", {
        eventName: "workflow_dispatch",
        ref: "refs/heads/feature",
      });
      const pushed = yield* resolveIn("auto", { eventName: "push", ref: "refs/heads/feature" });
      const production = yield* resolveIn("auto", { eventName: "workflow_dispatch" });

      expect(manual.notices).toEqual([
        {
          level: "notice",
          message: describeManualPreview("refs/heads/feature"),
          annotation: undefined,
        },
      ]);
      expect(pushed.notices).toEqual([]);
      expect(production.notices).toEqual([]);
    }),
  );

  it.effect("treats a push as a preview when the payload has no default branch", () =>
    Effect.gen(function* () {
      const { exit } = yield* resolveIn("auto", {
        eventName: "push",
        defaultBranch: Option.none(),
      });

      expect(exit).toEqual(Exit.succeed("preview"));
    }),
  );

  it.effect("always deploys a preview when preview is true", () =>
    Effect.gen(function* () {
      const { exit } = yield* resolveIn("true");

      expect(exit).toEqual(Exit.succeed("preview"));
    }),
  );

  it.effect.each([
    ["push to the default branch", {}],
    ["push to another branch", { ref: "refs/heads/release" }],
    ["manual run on another branch", { eventName: "workflow_dispatch", ref: "refs/heads/release" }],
    ["push with no default branch", { defaultBranch: Option.none() }],
  ] as const)("asks for production when preview is false on a %s", ([, context]) =>
    Effect.gen(function* () {
      const { exit, notices } = yield* resolveIn("false", context);

      expect(exit).toEqual(Exit.succeed("production"));
      expect(notices).toEqual([]);
    }),
  );

  it.effect.each([
    ["workflow run", { eventName: "workflow_run", ref: "refs/heads/main" }],
    ["pull request", { eventName: "pull_request", ref: "refs/pull/7/merge" }],
    ["schedule", { eventName: "schedule", ref: "refs/heads/main" }],
    ["release", { eventName: "release", ref: "refs/tags/v1.2.0" }],
  ] as const)("refuses production when preview is false on a %s", ([, context]) =>
    Effect.gen(function* () {
      const { exit, notices } = yield* resolveIn("false", context);

      expect(exit).toEqual(
        Exit.fail(new ProductionDeployNotAllowedError({ eventName: context.eventName })),
      );
      expect(notices).toEqual([]);
    }),
  );
});
