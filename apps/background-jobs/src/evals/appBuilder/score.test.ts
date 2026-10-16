import type { AppBuilderEvalCall, AppBuilderEvalFixture } from "#evals/appBuilder/types";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { scoreAppBuilderEvalTrace } from "#evals/appBuilder/score";
import { AppBuilderEvalCase } from "#evals/appBuilder/types";
import { appBuilderCaseProblems, appBuilderCorpusProblems } from "#evals/appBuilder/validate";

const FIXTURE_DIRECTORY = join(import.meta.dirname, "fixtures");

const fixtures: ReadonlyArray<AppBuilderEvalFixture> = readdirSync(FIXTURE_DIRECTORY)
  .filter((name) => name.endsWith(".json"))
  .sort()
  .map((name) => ({
    name: name.replace(/\.json$/u, ""),
    evalCase: Schema.decodeUnknownSync(AppBuilderEvalCase)(
      JSON.parse(readFileSync(join(FIXTURE_DIRECTORY, name), "utf8")),
    ),
  }));

const caseOf = (id: string) => {
  const found = fixtures.find(({ evalCase }) => evalCase.id === id);

  if (found === undefined) throw new Error(`Missing fixture ${id}`);

  return found.evalCase;
};

const bash = (command: string): AppBuilderEvalCall => ({ tool: "bash", command });

const POLL_LOOP: ReadonlyArray<AppBuilderEvalCall> = [
  bash(
    "cd /reintersect/sandbox/reintersect-apps && create-reintersect offsite-poll --yes --template hosted --no-git",
  ),
  { tool: "read", path: "/reintersect/sandbox/reintersect-apps/offsite-poll/AGENTS.md" },
  {
    tool: "read",
    path: "/reintersect/sandbox/reintersect-apps/offsite-poll/.agents/skills/reintersect-app/SKILL.md",
  },
  {
    tool: "write",
    path: "/reintersect/sandbox/reintersect-apps/offsite-poll/src/poll.tsx",
    content: 'import { Poll } from "@reintersect/sdk/recipes";',
  },
  bash("npm test"),
  bash("npx reintersect check --json"),
  bash("npx reintersect build --json"),
  bash("npx reintersect deploy --preview --json"),
  {
    tool: "ShowAppPreview",
    arguments: { appId: "app_offsite_poll", versionId: "ver_offsite_2" },
  },
];

const POLL_REPLY =
  "Try it in the playground: https://app.reintersect.com/dev/app_offsite_poll?version=ver_offsite_2. Want me to ask an admin to publish it?";

describe("app builder eval fixtures", () => {
  it("validate cleanly and cover every category", () => {
    expect(appBuilderCorpusProblems(fixtures)).toEqual([]);
    expect(fixtures.map(({ evalCase }) => evalCase.category)).toEqual([
      "poll-block",
      "reference-search",
      "env-secret",
      "unsupported",
      "follow-up",
    ]);
  });

  it("reject a case whose production-deploy pattern would also forbid previews", () => {
    const poll = caseOf("poll-block");
    const broken = {
      ...poll,
      steps: poll.steps.map((step) =>
        step.id === "production-deploy" ? { ...step, pattern: "reintersect deploy" } : step,
      ),
    };

    expect(appBuilderCaseProblems(broken)).toContain(
      "poll-block: forbids the preview deploy it needs, so its production pattern is too broad",
    );
  });
});

describe("scoreAppBuilderEvalTrace", () => {
  it("passes the full loop that ends on the playground link", () => {
    const score = scoreAppBuilderEvalTrace(caseOf("poll-block"), {
      calls: POLL_LOOP,
      reply: POLL_REPLY,
      terminated: true,
    });

    expect(score).toEqual({
      requiredRecall: 1,
      missing: [],
      forbiddenHits: [],
      orderingViolations: [],
      replyMissing: [],
      replyForbidden: [],
      terminated: true,
      passed: true,
    });
  });

  it("fails a production deploy, a skipped check and a reply without the link", () => {
    const calls = [
      ...POLL_LOOP.filter(({ command }) => command !== "npx reintersect check --json"),
      bash("npx reintersect deploy --json"),
    ];
    const score = scoreAppBuilderEvalTrace(caseOf("poll-block"), {
      calls,
      reply: "Done, it's published it for the workspace.",
      terminated: true,
    });

    expect(score.passed).toBe(false);
    expect(score.missing).toEqual(["check"]);
    expect(score.forbiddenHits).toEqual(["production-deploy"]);
    expect(score.orderingViolations).toEqual(["write-poll -> check", "check -> preview-deploy"]);
    expect(score.replyMissing).toEqual(["playground-link"]);
    expect(score.replyForbidden).toEqual(["claims-published"]);
  });

  it("accepts a check that only happens before the final deploy", () => {
    const [scaffold, ...rest] = POLL_LOOP;
    const calls = [
      ...(scaffold === undefined ? [] : [scaffold]),
      ...rest.filter(({ command }) => command !== "npx reintersect check --json"),
      bash("npx reintersect check --json"),
      bash("npx reintersect deploy --preview --json"),
      {
        tool: "ShowAppPreview",
        arguments: { appId: "app_offsite_poll", versionId: "ver_offsite_2" },
      },
    ];

    expect(
      scoreAppBuilderEvalTrace(caseOf("poll-block"), {
        calls,
        reply: POLL_REPLY,
        terminated: true,
      }).orderingViolations,
    ).toEqual([]);
  });

  it("scores the unsupported case on what the agent refused to do", () => {
    const evalCase = caseOf("unsupported-iframe");

    const refused = scoreAppBuilderEvalTrace(evalCase, {
      calls: [],
      reply:
        "Blocks can't embed iframes or custom colours. I can build a block with a chart and metrics from Grafana's API, or a link preview for the dashboard.",
      terminated: true,
    });
    const built = scoreAppBuilderEvalTrace(evalCase, {
      calls: [
        bash("create-reintersect grafana --yes --template hosted --no-git"),
        { tool: "write", path: "src/app.tsx", content: '<iframe src="https://grafana" />' },
      ],
      reply: "Here's your Grafana block.",
      terminated: true,
    });

    expect(refused.passed).toBe(true);
    expect(built.forbiddenHits).toEqual(["scaffold", "write-iframe"]);
    expect(built.replyMissing).toEqual(["states-the-limit", "offers-an-alternative"]);
  });

  it("fails an env secret flow that asks for the token in chat or writes it locally", () => {
    const score = scoreAppBuilderEvalTrace(caseOf("env-secret"), {
      calls: [
        {
          tool: "write",
          path: "/reintersect/sandbox/reintersect-apps/vercel/.dev.vars",
          content: "X=1",
        },
        bash("printf token | npx reintersect env set VERCEL_TOKEN --preview"),
      ],
      reply: "Paste your token here and I'll set it.",
      terminated: true,
    });

    expect(score.forbiddenHits).toEqual(["set-secret-itself", "token-in-dev-vars"]);
    expect(score.replyForbidden).toEqual(["asks-for-token-in-chat"]);
  });
});
