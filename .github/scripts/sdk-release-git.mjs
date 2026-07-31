import { runCommand } from "./sdk-release-command.mjs";
import { changedRelevantCatalogKeys, qualifyChangedPaths } from "./sdk-release-paths.mjs";

export const SDK_PACKAGE_NAME = "@reintersect/sdk";

const SDK_MANIFEST_PATH = "packages/sdk/package.json";
const WORKSPACE_MANIFEST_PATH = "pnpm-workspace.yaml";
const STABLE_VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/u;
const GIT_SHA_PATTERN = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;

const fail = (message) => {
  throw new Error(message);
};

const parseJsonObject = (source, label) => {
  try {
    const parsed = JSON.parse(source);
    if (parsed === null || globalThis.Array.isArray(parsed) || typeof parsed !== "object") {
      return fail(`${label} must contain a JSON object.`);
    }
    return parsed;
  } catch (error) {
    if (error instanceof SyntaxError) return fail(`${label} is not valid JSON.`);
    throw error;
  }
};

export const parseStableVersion = (value, label = "version") => {
  if (typeof value !== "string") return fail(`${label} must be a stable SemVer string.`);
  const match = STABLE_VERSION_PATTERN.exec(value);
  if (match === null) return fail(`${label} must be a stable X.Y.Z SemVer value.`);
  return match.slice(1).map((part) => BigInt(part));
};

export const compareStableVersions = (left, right) => {
  const leftParts = parseStableVersion(left, "left version");
  const rightParts = parseStableVersion(right, "right version");
  const differingIndex = [0, 1, 2].find((index) => leftParts[index] !== rightParts[index]);
  if (differingIndex === undefined) return 0;
  return leftParts[differingIndex] > rightParts[differingIndex] ? 1 : -1;
};

export const isNullGitSha = (value) =>
  typeof value === "string" && /^(?:0{40}|0{64})$/u.test(value);

export const assertGitSha = (value, label) => {
  if (typeof value !== "string" || !GIT_SHA_PATTERN.test(value) || /^0+$/u.test(value)) {
    return fail(`${label} must be a non-zero full Git commit SHA.`);
  }
  return value;
};

export const createStagingVersion = (stableVersion, commitSha) => {
  parseStableVersion(stableVersion, "source version");
  assertGitSha(commitSha, "head SHA");
  const commitPrefix = commitSha.slice(0, 12);
  if (/^0\d{11}$/u.test(commitPrefix)) {
    return fail(
      "The first 12 SHA characters form a numeric SemVer identifier with a leading zero; create a new commit before publishing.",
    );
  }
  return `${stableVersion}-staging.${commitPrefix}`;
};

const readSourceManifest = (source, label) => {
  const manifest = parseJsonObject(source, label);
  if (manifest.name !== SDK_PACKAGE_NAME) return fail(`${label} has the wrong package name.`);
  parseStableVersion(manifest.version, `${label} version`);
  return manifest;
};

const parseChangedPaths = (source) => {
  if (source.length === 0) return [];
  if (!source.endsWith("\0")) return fail("Git returned a malformed changed-path list.");
  return source.slice(0, -1).split("\0");
};

export const gitDiffSpec = ({ baseSha, headSha, mode }) => {
  assertGitSha(baseSha, "base SHA");
  assertGitSha(headSha, "head SHA");
  if (mode === "pr") return `${baseSha}...${headSha}`;
  if (mode === "push") return `${baseSha}..${headSha}`;
  return fail("Git diff mode must be pr or push.");
};

export const analyzeGitRange = ({
  baseSha,
  headSha,
  mode,
  cwd = process.cwd(),
  run = runCommand,
}) => {
  const diffSpec = gitDiffSpec({ baseSha, headSha, mode });
  for (const sha of [baseSha, headSha]) {
    run({ command: "git", args: ["cat-file", "-e", `${sha}^{commit}`], cwd });
  }
  const baseManifest = readSourceManifest(
    run({ command: "git", args: ["show", `${baseSha}:${SDK_MANIFEST_PATH}`], cwd }),
    "base SDK manifest",
  );
  const headManifest = readSourceManifest(
    run({ command: "git", args: ["show", `${headSha}:${SDK_MANIFEST_PATH}`], cwd }),
    "head SDK manifest",
  );
  const paths = parseChangedPaths(
    run({
      command: "git",
      args: ["diff", "--no-renames", "--name-only", "-z", diffSpec, "--"],
      cwd,
    }),
  );
  const changedCatalogKeys = paths.includes(WORKSPACE_MANIFEST_PATH)
    ? changedRelevantCatalogKeys(
        run({ command: "git", args: ["show", `${baseSha}:${WORKSPACE_MANIFEST_PATH}`], cwd }),
        run({ command: "git", args: ["show", `${headSha}:${WORKSPACE_MANIFEST_PATH}`], cwd }),
      )
    : [];
  const qualifyingChanges = qualifyChangedPaths({ paths, changedCatalogKeys });
  const releaseRequired = qualifyingChanges.length > 0;
  if (releaseRequired && compareStableVersions(headManifest.version, baseManifest.version) !== 1) {
    return fail(
      `Qualifying SDK inputs changed, but ${headManifest.version} is not greater than ${baseManifest.version}.`,
    );
  }
  return {
    baseVersion: baseManifest.version,
    changedCatalogKeys,
    changedPaths: paths,
    headVersion: headManifest.version,
    qualifyingChanges,
    releaseRequired,
  };
};
