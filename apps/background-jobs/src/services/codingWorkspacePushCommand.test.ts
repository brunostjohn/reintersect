import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { pushArguments, pushEnvironment, pushFailure } from "./codingWorkspacePushCommand";

const PUSH_URL = "https://github.com/acme/widget.git";
const BRANCH = "reintersect/fix-command-streaming";

describe("pushArguments", () => {
  it("pushes only the checked head to the claimed branch behind an explicit lease", () => {
    expect(
      pushArguments({ url: PUSH_URL, branch: BRANCH, source: "head-sha", expected: "remote-sha" }),
    ).toStrictEqual([
      "push",
      "--no-verify",
      "--no-follow-tags",
      "--recurse-submodules=no",
      "--porcelain",
      `--force-with-lease=refs/heads/${BRANCH}:remote-sha`,
      PUSH_URL,
      `head-sha:refs/heads/${BRANCH}`,
    ]);
  });

  it("requires a branch GitHub doesn't have yet to stay absent", () => {
    expect(
      pushArguments({ url: PUSH_URL, branch: BRANCH, source: "head-sha", expected: "" }),
    ).toContain(`--force-with-lease=refs/heads/${BRANCH}:`);
  });
});

describe("pushEnvironment", () => {
  it("isolates the push from repository config and keeps the placeholder header last", () => {
    const header = "Authorization: Basic cGxhY2Vob2xkZXI=";
    const environment: Readonly<Record<string, string>> = pushEnvironment({
      url: PUSH_URL,
      header,
    });
    const settings = Array.makeBy(Number(environment.GIT_CONFIG_COUNT), (index) => [
      environment[`GIT_CONFIG_KEY_${index}`],
      environment[`GIT_CONFIG_VALUE_${index}`],
    ]);

    expect(environment).toMatchObject({
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_ALLOW_PROTOCOL: "https",
      GIT_TERMINAL_PROMPT: "0",
    });
    expect(settings).toEqual(
      expect.arrayContaining([
        ["core.hooksPath", "/dev/null"],
        ["credential.helper", ""],
        [`http.${PUSH_URL}.proxy`, ""],
        [`http.${PUSH_URL}.extraheader`, ""],
        [`http.${PUSH_URL}.extraheader`, header],
        [`http.${PUSH_URL}.lowSpeedLimit`, "1000"],
        [`http.${PUSH_URL}.lowSpeedTime`, "20"],
      ]),
    );
  });
});

describe("pushFailure", () => {
  const classify = (output: string) => pushFailure({ branch: BRANCH, output });

  it("names a lease GitHub rejected and keeps Git's output", () => {
    const output = `To ${PUSH_URL}\n!\tHEAD:refs/heads/${BRANCH}\t[rejected] (stale info)\nDone`;

    expect(classify(output)).toMatchObject({
      code: "BRANCH_MOVED",
      message: `GitHub's copy of ${BRANCH} changed while Reintersect was pushing it.`,
      context: output,
    });
  });

  it("names a workflow change the App can't make", () => {
    const output =
      "! [remote rejected] HEAD -> branch (refusing to allow a GitHub App to create or update workflow `.github/workflows/ci.yml` without `workflows` permission)";

    expect(classify(output)).toMatchObject({
      code: "WORKFLOWS_PERMISSION_MISSING",
      context: output,
    });
    expect(classify(output).message).toContain("workflow files");
  });

  it("names a repository rule and surfaces GitHub's text", () => {
    const output = "remote: error: GH013: Repository rule violations found for refs/heads/x.";

    expect(classify(output)).toMatchObject({ code: "PROTECTED_BRANCH", context: output });
  });

  it("falls back to Git's own output for anything else", () => {
    expect(classify("fatal: unable to access the remote")).toMatchObject({
      code: "PUSH_REJECTED",
      message: `Git couldn't push ${BRANCH} to GitHub.`,
      context: "fatal: unable to access the remote",
    });
  });
});
