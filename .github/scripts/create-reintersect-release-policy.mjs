import { appendFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { runCommand } from "./sdk-release-command.mjs";
import {
  assertGitSha,
  compareStableVersions,
  gitDiffSpec,
  isNullGitSha,
  parseStableVersion,
} from "./sdk-release-git.mjs";
import { parseRegistryVersions } from "./sdk-release-publish.mjs";

export const CREATE_REINTERSECT_PACKAGE_NAME = "create-reintersect";

const MANIFEST_PATH = "packages/create-reintersect/package.json";
const SDK_MANIFEST_PATH = "packages/sdk/package.json";
const PACKAGE_PREFIX = "packages/create-reintersect/";
const BUNDLED_INPUTS = new Set(["packages/deploy-action/src/workflow.ts"]);

const fail = (message) => {
  throw new Error(message);
};

const isTestOnlyPath = (path) =>
  /(?:^|\/)(?:__fixtures__|__tests__|test|tests)(?:\/|$)/u.test(path) ||
  /\.(?:bench|spec|test)\.[^/]+$/u.test(path) ||
  /(?:^|\/)vitest\.config\.[^/]+$/u.test(path);

export const isCreateReintersectInput = (path) =>
  !isTestOnlyPath(path) && (path.startsWith(PACKAGE_PREFIX) || BUNDLED_INPUTS.has(path));

const parseManifest = (source, label) => {
  try {
    return JSON.parse(source) ?? {};
  } catch {
    return fail(`${label} is not valid JSON.`);
  }
};

const versionAt = ({ sha, path, cwd, run }) => {
  const label = `${path} at ${sha.slice(0, 12)}`;
  const { version } = parseManifest(
    run({ command: "git", args: ["show", `${sha}:${path}`], cwd }),
    label,
  );
  parseStableVersion(version, `${label} version`);
  return version;
};

const existsAt = ({ sha, path, cwd, run }) =>
  run({ command: "git", args: ["ls-tree", "--name-only", sha, "--", path], cwd }).trim().length > 0;

const changedPaths = ({ baseSha, headSha, mode, cwd, run }) => {
  const source = run({
    command: "git",
    args: [
      "diff",
      "--no-renames",
      "--name-only",
      "-z",
      gitDiffSpec({ baseSha, headSha, mode }),
      "--",
    ],
    cwd,
  });
  return source.length === 0 ? [] : source.slice(0, -1).split("\0");
};

export const analyzeCreateReintersectRange = ({
  baseSha,
  headSha,
  mode,
  cwd = process.cwd(),
  run = runCommand,
}) => {
  const inputs = changedPaths({ baseSha, headSha, mode, cwd, run }).filter(
    isCreateReintersectInput,
  );
  const headVersion = versionAt({ sha: headSha, path: MANIFEST_PATH, cwd, run });
  const baseSdkVersion = versionAt({ sha: baseSha, path: SDK_MANIFEST_PATH, cwd, run });
  const headSdkVersion = versionAt({ sha: headSha, path: SDK_MANIFEST_PATH, cwd, run });
  const sdkMoved = compareStableVersions(headSdkVersion, baseSdkVersion) !== 0;
  const releaseRequired = inputs.length > 0 || sdkMoved;
  if (!existsAt({ sha: baseSha, path: MANIFEST_PATH, cwd, run })) {
    return { headVersion, inputs, releaseRequired, sdkMoved, versionIncreased: true };
  }
  const baseVersion = versionAt({ sha: baseSha, path: MANIFEST_PATH, cwd, run });
  return {
    baseSdkVersion,
    baseVersion,
    headSdkVersion,
    headVersion,
    inputs,
    releaseRequired,
    sdkMoved,
    versionIncreased: compareStableVersions(headVersion, baseVersion) === 1,
  };
};

const releaseReasons = ({ inputs, sdkMoved, baseSdkVersion, headSdkVersion }) => [
  ...(inputs.length > 0 ? [`its inputs changed (${inputs.slice(0, 3).join(", ")})`] : []),
  ...(sdkMoved ? [`@reintersect/sdk moved from ${baseSdkVersion} to ${headSdkVersion}`] : []),
];

const readRegistryVersions = ({ cwd, run }) =>
  parseRegistryVersions(
    run({
      command: "npm",
      args: ["view", CREATE_REINTERSECT_PACKAGE_NAME, "versions", "--json"],
      cwd,
    }),
  );

export const checkCreateReintersectPr = ({
  baseSha,
  headSha,
  registryVersions,
  cwd = process.cwd(),
  gitRun = runCommand,
  npmRun = runCommand,
}) => {
  const analysis = analyzeCreateReintersectRange({
    baseSha,
    headSha,
    mode: "pr",
    cwd,
    run: gitRun,
  });
  if (!analysis.releaseRequired) return analysis;
  if (!analysis.versionIncreased) {
    return fail(
      `create-reintersect must go above ${analysis.baseVersion} because ${releaseReasons(analysis).join(" and ")}. Raise "version" in ${MANIFEST_PATH}.`,
    );
  }
  const versions = registryVersions ?? readRegistryVersions({ cwd, run: npmRun });
  if (versions.includes(analysis.headVersion)) {
    return fail(
      `${CREATE_REINTERSECT_PACKAGE_NAME}@${analysis.headVersion} already exists on npm.`,
    );
  }
  return analysis;
};

export const checkCreateReintersectPush = ({
  baseSha,
  headSha,
  cwd = process.cwd(),
  run = runCommand,
}) => {
  assertGitSha(headSha, "head SHA");
  if (isNullGitSha(baseSha)) return { releaseRequired: false };
  if (!existsAt({ sha: headSha, path: MANIFEST_PATH, cwd, run })) return { releaseRequired: false };
  if (!existsAt({ sha: baseSha, path: MANIFEST_PATH, cwd, run })) return { releaseRequired: true };
  const baseVersion = versionAt({ sha: baseSha, path: MANIFEST_PATH, cwd, run });
  const headVersion = versionAt({ sha: headSha, path: MANIFEST_PATH, cwd, run });
  return { releaseRequired: compareStableVersions(headVersion, baseVersion) === 1 };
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
    const analysis = checkCreateReintersectPr({ baseSha: args[0], headSha: args[1] });
    await writeWorkflowOutputs({ release_required: analysis.releaseRequired });
    return;
  }
  if (command === "check-push") {
    requireArgumentCount(args, 2, "check-push <before-sha> <head-sha>");
    const result = checkCreateReintersectPush({ baseSha: args[0], headSha: args[1] });
    await writeWorkflowOutputs({ release_required: result.releaseRequired });
    return;
  }
  return fail("Usage: create-reintersect-release-policy.mjs <check-pr|check-push> ...");
};

const isMainModule =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMainModule) {
  try {
    await runCli(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(
      `${error instanceof Error ? error.message : "create-reintersect release policy failed."}\n`,
    );
    process.exitCode = 1;
  }
}
