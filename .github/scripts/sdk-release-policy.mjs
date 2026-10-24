import { appendFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  analyzeGitRange,
  assertGitSha,
  createStagingVersion,
  isNullGitSha,
} from "./sdk-release-git.mjs";
import {
  checkPrPolicy,
  evaluateRegistryPublish,
  readRegistryState,
  rewriteGeneratedManifest,
  withUnpublishedMainRelease,
} from "./sdk-release-publish.mjs";

export {
  analyzeGitRange,
  assertGitSha,
  compareStableVersions,
  createStagingVersion,
  gitDiffSpec,
  isNullGitSha,
  parseStableVersion,
  SDK_PACKAGE_NAME,
} from "./sdk-release-git.mjs";
export {
  changedRelevantCatalogKeys,
  classifyReleasePath,
  qualifyChangedPaths,
} from "./sdk-release-paths.mjs";
export {
  checkPrPolicy,
  evaluateRegistryPublish,
  parseRegistryState,
  parseRegistryVersions,
  readRegistryState,
  rewriteGeneratedManifest,
  withUnpublishedMainRelease,
} from "./sdk-release-publish.mjs";

const fail = (message) => {
  throw new Error(message);
};

const workflowValues = (analysis) => ({
  base_version: analysis.baseVersion,
  release_required: analysis.releaseRequired,
  source_version: analysis.headVersion,
});

const targetVersionForPush = ({ analysis, branch, headSha }) => {
  if (!analysis.releaseRequired) return "";
  return branch === "dev"
    ? createStagingVersion(analysis.headVersion, headSha)
    : analysis.headVersion;
};

export const createPushOutputs = ({ analysis, branch, headSha }) => {
  if (branch !== "dev" && branch !== "main") return fail("Release branch must be dev or main.");
  return {
    ...workflowValues(analysis),
    npm_tag: branch === "dev" ? "staging" : "",
    target_version: targetVersionForPush({ analysis, branch, headSha }),
  };
};

export const checkPushPolicy = ({ baseSha, headSha, branch, cwd = process.cwd(), run, npmRun }) => {
  if (isNullGitSha(baseSha)) {
    assertGitSha(headSha, "head SHA");
    return createPushOutputs({
      analysis: { baseVersion: "", headVersion: "", releaseRequired: false },
      branch,
      headSha,
    });
  }
  const analysis = withUnpublishedMainRelease({
    analysis: analyzeGitRange({ baseSha, headSha, mode: "push", cwd, run }),
    branch,
    cwd,
    npmRun,
  });
  return createPushOutputs({ analysis, branch, headSha });
};

const writeWorkflowOutputs = async (values) => {
  const content = `${Object.entries(values)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join("\n")}\n`;
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: GitHub Actions defines this output file.
  const outputPath = process.env.GITHUB_OUTPUT;
  if (outputPath === undefined || outputPath.length === 0) {
    process.stdout.write(content);
    return;
  }
  await appendFile(outputPath, content);
};

const requireArgumentCount = (args, count, usage) => {
  if (args.length !== count) return fail(`Usage: ${usage}`);
};

export const runCli = async (argv) => {
  const [command, ...args] = argv;
  if (command === "check-pr") {
    requireArgumentCount(args, 2, "check-pr <base-sha> <head-sha>");
    const analysis = checkPrPolicy({ baseSha: args[0], headSha: args[1] });
    await writeWorkflowOutputs(workflowValues(analysis));
    return;
  }
  if (command === "check-push") {
    requireArgumentCount(args, 3, "check-push <before-sha> <head-sha> <dev|main>");
    const [baseSha, headSha, branch] = args;
    await writeWorkflowOutputs(checkPushPolicy({ baseSha, headSha, branch }));
    return;
  }
  if (command === "check-registry") {
    requireArgumentCount(args, 2, "check-registry <target-version> <dev|main>");
    const [targetVersion, branch] = args;
    const result = evaluateRegistryPublish({
      branch,
      registryState: readRegistryState(),
      targetVersion,
    });
    await writeWorkflowOutputs({
      publish_reason: result.reason,
      should_publish: result.shouldPublish,
    });
    return;
  }
  if (command === "prepare-dist") {
    requireArgumentCount(args, 2, "prepare-dist <source-version> <target-version>");
    const result = await rewriteGeneratedManifest({
      sourceVersion: args[0],
      targetVersion: args[1],
    });
    await writeWorkflowOutputs({ prepared_version: result.targetVersion });
    return;
  }
  return fail(
    "Usage: sdk-release-policy.mjs <check-pr|check-push|check-registry|prepare-dist> ...",
  );
};

const isMainModule =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMainModule) {
  try {
    await runCli(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(
      `${error instanceof Error ? error.message : "SDK release policy failed."}\n`,
    );
    process.exitCode = 1;
  }
}
