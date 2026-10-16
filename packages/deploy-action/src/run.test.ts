import type { ReintersectCli } from "./services";
import type { FakeToolkitOptions } from "./testFixtures";
import { Path } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { describeForkPullRequest } from "./report";
import { runDeployAction } from "./run";
import {
  DEPLOY_TOKEN,
  fakeCli,
  fakeComments,
  fakeHttp,
  fakeToolkit,
  ID_TOKEN,
  passingCli,
} from "./testFixtures";

const issuedFor = (previewOnly: boolean) => ({
  status: 200,
  body: {
    appId: "app_1",
    deployToken: DEPLOY_TOKEN,
    expiresAt: "2026-10-05T10:15:00.000Z",
    previewOnly,
  },
});

const issued = issuedFor(false);

const HEAD_SHA = "fedcba9876543210fedcba9876543210fedcba98";

const pullRequestContext = {
  eventName: "pull_request",
  ref: "refs/pull/7/merge",
  pullRequest: Option.some({
    number: 7,
    headSha: HEAD_SHA,
    headRepository: Option.some("acme/release-gate"),
  }),
} as const;

interface HarnessOptions extends FakeToolkitOptions {
  readonly cli?: {
    readonly runs: ReadonlyArray<unknown>;
    readonly layer: Layer.Layer<ReintersectCli>;
  };
  readonly commentFailure?: string;
  readonly exchange?: ReturnType<typeof fakeHttp>;
}

const harness = (options: HarnessOptions = {}) => {
  const toolkit = fakeToolkit(options);
  const cli = options.cli ?? passingCli();
  const comments = fakeComments([], options.commentFailure);
  const http = options.exchange ?? fakeHttp(() => issued);

  return {
    toolkit: toolkit.record,
    cli,
    comments: comments.comments,
    http,
    layer: Layer.mergeAll(toolkit.layer, cli.layer, comments.layer, http.layer, Path.layer),
  };
};

describe("runDeployAction", () => {
  it.effect("deploys a pull request as a preview and comments the playground link", () => {
    const run = harness({ context: pullRequestContext });

    return Effect.gen(function* () {
      yield* runDeployAction;

      expect(run.toolkit.failures).toEqual([]);
      expect(run.cli.runs).toEqual([
        expect.objectContaining({ directory: "/workspace", args: ["check", "--json"] }),
        expect.objectContaining({ args: ["deploy", "--json", "--preview"] }),
      ]);
      expect(run.toolkit.outputs).toEqual(
        new Map([
          ["version-id", "ver_9"],
          ["playground-url", "https://app.reintersect.com/dev/app_1?version=ver_9"],
        ]),
      );
      expect([...run.comments.values()].map(({ body }) => body.split("\n")[0])).toEqual([
        "<!-- reintersect-deploy:app_1 -->",
      ]);
      expect([...run.comments.values()][0]?.body).toContain("Deployed from fedcba9.");
      expect(run.toolkit.secrets).toEqual([ID_TOKEN, DEPLOY_TOKEN]);
      expect(run.toolkit.logs.join("\n")).not.toContain(DEPLOY_TOKEN);
      expect(run.toolkit.logs.join("\n")).not.toContain(ID_TOKEN);
    }).pipe(Effect.provide(run.layer));
  });

  it.effect("deploys a push to the default branch to production without a comment", () => {
    const run = harness();

    return Effect.gen(function* () {
      yield* runDeployAction;

      expect(run.toolkit.failures).toEqual([]);
      expect(run.cli.runs[1]).toEqual(expect.objectContaining({ args: ["deploy", "--json"] }));
      expect(run.comments.size).toBe(0);
    }).pipe(Effect.provide(run.layer));
  });

  it.effect("treats a workflow_run on the default branch as a preview", () => {
    const run = harness({
      context: { eventName: "workflow_run" },
      exchange: fakeHttp(() => issuedFor(true)),
    });

    return Effect.gen(function* () {
      yield* runDeployAction;

      expect(run.toolkit.failures).toEqual([]);
      expect(run.cli.runs[1]).toEqual(
        expect.objectContaining({ args: ["deploy", "--json", "--preview"] }),
      );
    }).pipe(Effect.provide(run.layer));
  });

  it.effect("stops before checking when a production run gets a preview-only token", () => {
    const run = harness({ exchange: fakeHttp(() => issuedFor(true)) });

    return Effect.gen(function* () {
      yield* runDeployAction;

      expect(run.cli.runs).toEqual([]);
      expect(run.toolkit.outputs.size).toBe(0);
      expect(run.toolkit.failures).toHaveLength(1);
      expect(run.toolkit.failures[0]).toContain("This run can only deploy previews.");
      expect(run.toolkit.secrets).toEqual([ID_TOKEN, DEPLOY_TOKEN]);
    }).pipe(Effect.provide(run.layer));
  });

  it.effect("skips the comment when comment is false", () => {
    const run = harness({ context: pullRequestContext, inputs: { comment: "false" } });

    return Effect.gen(function* () {
      yield* runDeployAction;

      expect(run.toolkit.failures).toEqual([]);
      expect(run.comments.size).toBe(0);
    }).pipe(Effect.provide(run.layer));
  });

  it.effect("warns instead of failing when it can't comment", () => {
    const run = harness({
      context: pullRequestContext,
      commentFailure: "Resource not accessible by integration",
    });

    return Effect.gen(function* () {
      yield* runDeployAction;

      expect(run.toolkit.failures).toEqual([]);
      expect(run.toolkit.annotations).toEqual([
        {
          level: "warning",
          message:
            "Couldn't comment on pull request #7: Resource not accessible by integration. Give the job pull-requests: write permission, or set comment to false.",
          annotation: undefined,
        },
      ]);
    }).pipe(Effect.provide(run.layer));
  });

  it.effect("tells the user where to trust the repository", () => {
    const run = harness({
      exchange: fakeHttp(() => ({
        status: 403,
        body: {
          _tag: "ReintersectAppOidcUntrustedError",
          message: "This repository can't deploy this app.",
          path: [],
          repository: "acme/release-gate",
        },
      })),
    });

    return Effect.gen(function* () {
      yield* runDeployAction;

      expect(run.cli.runs).toEqual([]);
      expect(run.toolkit.failures).toHaveLength(1);
      expect(run.toolkit.failures[0]).toContain("Reintersect doesn't trust acme/release-gate");
      expect(run.toolkit.failures[0]).toContain(
        "Settings → Developer → Apps, pick the app, and look under Deploy from GitHub.",
      );
    }).pipe(Effect.provide(run.layer));
  });

  it.effect("explains a preview-only refusal", () => {
    const run = harness({
      cli: fakeCli(({ args }) =>
        args[0] === "deploy"
          ? {
              exitCode: 1,
              stdout: JSON.stringify({
                error: {
                  tag: "ReintersectAppDeployTargetForbiddenError",
                  message: "This deploy token can only change previews.",
                },
              }),
            }
          : { exitCode: 0, stdout: JSON.stringify({ findings: [] }) },
      ),
    });

    return Effect.gen(function* () {
      yield* runDeployAction;

      expect(run.toolkit.failures[0]).toContain("This run can only deploy previews.");
      expect(run.toolkit.outputs.size).toBe(0);
    }).pipe(Effect.provide(run.layer));
  });

  it.effect("stops before deploying when the check finds errors", () => {
    const run = harness({
      cli: fakeCli(({ args }) => ({
        exitCode: args[0] === "check" ? 1 : 0,
        stdout: JSON.stringify({
          findings: [{ severity: "error", code: "duplicate-action", message: "Duplicate." }],
        }),
      })),
    });

    return Effect.gen(function* () {
      yield* runDeployAction;

      expect(run.cli.runs).toHaveLength(1);
      expect(run.toolkit.failures).toEqual([
        "reintersect check found 1 error. They are annotated on the files above.",
      ]);
    }).pipe(Effect.provide(run.layer));
  });

  it.effect("fails with the CLI's message when check prints an error instead of findings", () => {
    const run = harness({
      cli: fakeCli(() => ({
        exitCode: 1,
        stdout: JSON.stringify({
          error: {
            tag: "CliProjectNotFoundError",
            message: "There is no package.json in /workspace.",
          },
        }),
      })),
    });

    return Effect.gen(function* () {
      yield* runDeployAction;

      expect(run.cli.runs).toHaveLength(1);
      expect(run.toolkit.failures).toEqual([
        "reintersect check couldn't finish: There is no package.json in /workspace.",
      ]);
    }).pipe(Effect.provide(run.layer));
  });

  it.effect.each([
    ["from a fork", Option.some("someone/release-gate")],
    ["whose fork was deleted", Option.none()],
  ] as const)("skips a pull request %s with a notice instead of failing", ([, headRepository]) => {
    const run = harness({
      context: {
        ...pullRequestContext,
        pullRequest: Option.some({ number: 7, headSha: HEAD_SHA, headRepository }),
      },
    });

    return Effect.gen(function* () {
      yield* runDeployAction;

      expect(run.toolkit.failures).toEqual([]);
      expect(run.toolkit.audiences).toEqual([]);
      expect(run.cli.runs).toEqual([]);
      expect(run.comments.size).toBe(0);
      expect(run.toolkit.annotations).toEqual([
        {
          level: "notice",
          message: describeForkPullRequest(7),
          annotation: undefined,
        },
      ]);
    }).pipe(Effect.provide(run.layer));
  });

  it.effect("rejects a base-url that isn't https before asking GitHub for a token", () => {
    const run = harness({ inputs: { "base-url": "http://api.reintersect.com" } });

    return Effect.gen(function* () {
      yield* runDeployAction;

      expect(run.toolkit.audiences).toEqual([]);
      expect(run.toolkit.failures).toEqual([
        "Set base-url to an https origin, like https://api.reintersect.com.",
      ]);
    }).pipe(Effect.provide(run.layer));
  });

  it.effect("uses the base-url origin as the OIDC audience", () => {
    const run = harness({ inputs: { "base-url": "https://api.staging.reintersect.com/" } });

    return Effect.gen(function* () {
      yield* runDeployAction;

      expect(run.toolkit.audiences).toEqual(["https://api.staging.reintersect.com"]);
      expect(run.http.requests[0]?.url).toBe(
        "https://api.staging.reintersect.com/v0/apps/deploy-tokens/oidc",
      );
    }).pipe(Effect.provide(run.layer));
  });
});
