import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { runCommand } from "./sdk-release-command.mjs";
import {
  analyzeGitRange,
  compareStableVersions,
  parseStableVersion,
  SDK_PACKAGE_NAME,
} from "./sdk-release-git.mjs";

const NPM_VERSION_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u;
const STAGING_VERSION_PATTERN =
  /^((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))-staging\.([0-9a-f]{12})$/u;

const fail = (message) => {
  throw new Error(message);
};

const parseJson = (source, label) => {
  try {
    return JSON.parse(source);
  } catch {
    return fail(`${label} is not valid JSON.`);
  }
};

const parseJsonObject = (source, label) => {
  const parsed = parseJson(source, label);
  if (parsed === null || globalThis.Array.isArray(parsed) || typeof parsed !== "object") {
    return fail(`${label} must contain a JSON object.`);
  }
  return parsed;
};

const parseStagingVersion = (value, label = "staging version") => {
  if (typeof value !== "string") return fail(`${label} must be a string.`);
  const match = STAGING_VERSION_PATTERN.exec(value);
  if (match === null) return fail(`${label} must be X.Y.Z-staging.<12-char-commit>.`);
  parseStableVersion(match[1], `${label} base`);
  if (/^0\d{11}$/u.test(match[2])) {
    return fail(`${label} has a numeric commit identifier with a leading zero.`);
  }
  return { baseVersion: match[1], commit: match[2] };
};

const parseNpmVersion = (value, label) => {
  const match = typeof value === "string" ? NPM_VERSION_PATTERN.exec(value) : null;
  if (match === null) {
    return fail(`${label} is not a valid npm SemVer value.`);
  }
  if (match[4]?.split(".").some((part) => /^0\d+$/u.test(part)) === true) {
    return fail(`${label} has a numeric prerelease identifier with a leading zero.`);
  }
  return {
    stableBaseVersion: match[4] === undefined ? `${match[1]}.${match[2]}.${match[3]}` : null,
  };
};

const assertNpmVersion = (value, label) => {
  parseNpmVersion(value, label);
  return value;
};

export const parseRegistryVersions = (versionsJson) => {
  const versionsValue = parseJson(versionsJson, "npm versions response");
  const versions = typeof versionsValue === "string" ? [versionsValue] : versionsValue;
  return validateRegistryVersions(versions);
};

const validateRegistryVersions = (versions) => {
  if (!globalThis.Array.isArray(versions) || versions.length === 0) {
    return fail("npm returned an invalid or empty versions list.");
  }
  versions.forEach((version, index) => {
    assertNpmVersion(version, `npm version ${index}`);
  });
  return versions;
};

export const parseRegistryState = ({ versionsJson, distTagsJson }) => {
  const versions = parseRegistryVersions(versionsJson);
  const distTags = parseJsonObject(distTagsJson, "npm dist-tags response");
  Object.entries(distTags).forEach(([tag, version]) => {
    assertNpmVersion(version, `npm dist-tag ${tag}`);
  });
  return { distTags, versions };
};

const readRegistryVersions = ({ cwd, run }) =>
  parseRegistryVersions(
    run({ command: "npm", args: ["view", SDK_PACKAGE_NAME, "versions", "--json"], cwd }),
  );

export const readRegistryState = ({ cwd = process.cwd(), run = runCommand } = {}) =>
  parseRegistryState({
    versionsJson: run({
      command: "npm",
      args: ["view", SDK_PACKAGE_NAME, "versions", "--json"],
      cwd,
    }),
    distTagsJson: run({
      command: "npm",
      args: ["view", SDK_PACKAGE_NAME, "dist-tags", "--json"],
      cwd,
    }),
  });

const highestPublishedStableVersion = (versions) =>
  versions
    .flatMap((version, index) => {
      const { stableBaseVersion } = parseNpmVersion(version, `npm version ${index}`);
      return stableBaseVersion === null ? [] : [stableBaseVersion];
    })
    .reduce(
      (highest, version) =>
        highest === undefined || compareStableVersions(version, highest) > 0 ? version : highest,
      undefined,
    );

export const evaluateRegistryPublish = ({ branch, registryState, targetVersion }) => {
  if (branch !== "dev" && branch !== "main") return fail("Release branch must be dev or main.");
  if (branch === "main") {
    parseStableVersion(targetVersion, "main target version");
  } else {
    parseStagingVersion(targetVersion, "dev target version");
  }
  if (registryState.versions.includes(targetVersion)) {
    return { reason: "version-exists", shouldPublish: false };
  }
  if (branch === "main") {
    const highestStableVersion = highestPublishedStableVersion(registryState.versions);
    if (
      highestStableVersion !== undefined &&
      compareStableVersions(targetVersion, highestStableVersion) <= 0
    ) {
      return fail(
        `Refusing to publish main ${targetVersion}; it is not greater than published stable ${highestStableVersion}.`,
      );
    }
    return { reason: "version-absent", shouldPublish: true };
  }

  const target = parseStagingVersion(targetVersion, "dev target version");
  const currentStagingVersion = registryState.distTags.staging;
  if (currentStagingVersion === undefined) {
    return { reason: "version-absent", shouldPublish: true };
  }
  const current = parseStagingVersion(currentStagingVersion, "current staging dist-tag");
  if (compareStableVersions(current.baseVersion, target.baseVersion) >= 0) {
    return fail(
      `Refusing to replace staging ${currentStagingVersion} with stale or colliding ${targetVersion}.`,
    );
  }
  return { reason: "version-absent", shouldPublish: true };
};

export const checkPrPolicy = ({
  baseSha,
  headSha,
  registryVersions,
  cwd = process.cwd(),
  gitRun,
  npmRun = runCommand,
}) => {
  const analysis = analyzeGitRange({ baseSha, headSha, mode: "pr", cwd, run: gitRun });
  if (!analysis.releaseRequired) return analysis;
  const versions =
    registryVersions === undefined
      ? readRegistryVersions({ cwd, run: npmRun })
      : validateRegistryVersions(registryVersions);
  if (versions.includes(analysis.headVersion)) {
    return fail(`${SDK_PACKAGE_NAME}@${analysis.headVersion} already exists on npm.`);
  }
  return analysis;
};

export const withUnpublishedMainRelease = ({
  analysis,
  branch,
  cwd = process.cwd(),
  npmRun = runCommand,
}) => {
  if (branch !== "main" || analysis.releaseRequired) return analysis;
  const versions = readRegistryVersions({ cwd, run: npmRun });
  const highestStableVersion = highestPublishedStableVersion(versions);
  const unpublished =
    !versions.includes(analysis.headVersion) &&
    (highestStableVersion === undefined ||
      compareStableVersions(analysis.headVersion, highestStableVersion) > 0);
  return unpublished ? { ...analysis, releaseRequired: true } : analysis;
};

const validateGeneratedManifest = ({ distManifest, sourceManifest, targetVersion }) => {
  if (sourceManifest.name !== SDK_PACKAGE_NAME || distManifest.name !== SDK_PACKAGE_NAME) {
    return fail("Source and generated manifests must belong to @reintersect/sdk.");
  }
  const sourceVersion = sourceManifest.version;
  parseStableVersion(sourceVersion, "source manifest version");
  if (distManifest.version !== sourceVersion) {
    return fail("Generated manifest version does not match the source manifest.");
  }
  if (sourceManifest.private !== false || distManifest.private !== false) {
    return fail("Source and generated SDK manifests must be public.");
  }
  if (distManifest.publishConfig?.access !== "public") {
    return fail("Generated SDK manifest must use public npm access.");
  }
  if (Object.hasOwn(distManifest.publishConfig, "provenance")) {
    return fail("Generated SDK manifest must not explicitly enable npm provenance.");
  }
  if (/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/u.test(targetVersion)) {
    if (targetVersion !== sourceVersion) {
      return fail("A stable target must exactly match the source manifest version.");
    }
  } else if (parseStagingVersion(targetVersion).baseVersion !== sourceVersion) {
    return fail("A staging target must use the source manifest version as its base.");
  }
  return { sourceVersion, targetVersion };
};

export const rewriteGeneratedManifest = async ({
  sourceVersion,
  targetVersion,
  sourcePath = resolve("packages/sdk/package.json"),
  distPath = resolve("packages/sdk/dist/package.json"),
}) => {
  const [sourceText, distText] = await Promise.all([
    readFile(sourcePath, "utf8"),
    readFile(distPath, "utf8"),
  ]);
  const sourceManifest = parseJsonObject(sourceText, "source SDK manifest");
  const distManifest = parseJsonObject(distText, "generated SDK manifest");
  if (sourceVersion !== sourceManifest.version) {
    return fail("Expected source version does not match the source SDK manifest.");
  }
  const result = validateGeneratedManifest({ distManifest, sourceManifest, targetVersion });
  await writeFile(
    distPath,
    `${JSON.stringify({ ...distManifest, version: targetVersion }, null, 2)}\n`,
  );
  return result;
};
