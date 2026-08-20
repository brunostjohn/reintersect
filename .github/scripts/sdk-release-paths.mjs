const RELEVANT_CATALOG_KEYS = ["@effect/platform", "effect", "emoji-regex"];
const SOURCE_PREFIXES = ["packages/api/src/", "packages/jsx/src/", "packages/sdk/src/"];
const PACKAGE_MANIFESTS = new Set([
  "packages/api/package.json",
  "packages/jsx/package.json",
  "packages/sdk/package.json",
]);
const SDK_PACKAGING_FILES = new Set([
  "packages/sdk/README.md",
  "packages/sdk/tsconfig.build.json",
  "packages/sdk/tsconfig.bundle.json",
  "packages/sdk/tsconfig.json",
  "packages/sdk/tsdown.config.ts",
]);

const fail = (message) => {
  throw new Error(message);
};

const isTestOnlyPath = (path) =>
  /(?:^|\/)(?:__fixtures__|__tests__|test|tests|testFixtures)(?:\/|$)/u.test(path) ||
  /\.(?:bench|spec|test|typecheck)\.[^/]+$/u.test(path) ||
  /(?:^|\/)(?:jest|vitest)(?:\.[^/]+)?\.config\.[^/]+$/u.test(path) ||
  /(?:^|\/)tsconfig\.test\.json$/u.test(path);

const isReleasePolicySource = (path) =>
  path.startsWith(".github/scripts/sdk-release-") &&
  path.endsWith(".mjs") &&
  !path.endsWith(".test.mjs");

export const classifyReleasePath = ({ path, changedCatalogKeys = [] }) => {
  if (typeof path !== "string" || path.length === 0 || path.includes("\0")) {
    return fail("Changed paths must be non-empty strings without NUL bytes.");
  }
  if (path === "pnpm-workspace.yaml") {
    return changedCatalogKeys.length > 0 ? `catalog:${changedCatalogKeys.join(",")}` : null;
  }
  if (path === "pnpm-lock.yaml" || isTestOnlyPath(path)) return null;
  if (PACKAGE_MANIFESTS.has(path)) return "package-manifest";
  if (SOURCE_PREFIXES.some((prefix) => path.startsWith(prefix))) return "production-source";
  if (
    SDK_PACKAGING_FILES.has(path) ||
    isReleasePolicySource(path) ||
    (path.startsWith("packages/sdk/scripts/") && path !== "packages/sdk/scripts/verifyTsconfig.mjs")
  ) {
    return "sdk-package-build";
  }
  if (path === "tsconfig.json" || path.startsWith("config/typescript-config/")) {
    return "shared-typescript-config";
  }
  return null;
};

const unquoteYamlScalar = (value, label) => {
  const withoutComment = value.replace(/\s+#.*$/u, "").trim();
  if (withoutComment.length === 0) return fail(`${label} has no catalog value.`);
  const [quote] = withoutComment;
  if ((quote === '"' || quote === "'") && withoutComment.at(-1) === quote) {
    return withoutComment.slice(1, -1);
  }
  return withoutComment;
};

const isTopLevelKey = (line) => /^(?:[A-Za-z0-9_-]+|["'][^"']+["']):/u.test(line);

const blockAfter = (lines, headerIndex, isBlockEnd) => {
  const tail = lines.slice(headerIndex + 1);
  const end = tail.findIndex(isBlockEnd);
  return end === -1 ? tail : tail.slice(0, end);
};

const defaultCatalogBlock = (lines, label) => {
  const header = lines.findIndex((line) => /^catalog:\s*(?:#.*)?$/u.test(line));
  if (header === -1) return fail(`${label} has no top-level catalog.`);
  return { block: blockAfter(lines, header, isTopLevelKey), indent: 2 };
};

const effectCatalogBlock = (lines) => {
  const root = lines.findIndex((line) => /^catalogs:\s*(?:#.*)?$/u.test(line));
  if (root === -1) return undefined;
  const named = blockAfter(lines, root, isTopLevelKey);
  const header = named.findIndex((line) =>
    /^ {2}(?:["']effect["']|effect):\s*(?:#.*)?$/u.test(line),
  );
  if (header === -1) return undefined;
  return { block: blockAfter(named, header, (line) => /^ {2}\S/u.test(line)), indent: 4 };
};

const catalogEntryValues = ({ block, indent }, key) => {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const pattern = new RegExp(
    `^ {${indent}}(?:["']${escapedKey}["']|${escapedKey}):\\s*(.*?)\\s*$`,
    "u",
  );
  return block.flatMap((line) => {
    const match = pattern.exec(line);
    return match === null ? [] : [match[1]];
  });
};

const extractCatalogValues = (source, label) => {
  if (typeof source !== "string") return fail(`${label} could not be read.`);
  const lines = source.split(/\r?\n/u);
  const searched = [defaultCatalogBlock(lines, label), effectCatalogBlock(lines)].filter(
    (candidate) => candidate !== undefined,
  );
  return new Map(
    RELEVANT_CATALOG_KEYS.map((key) => {
      const matches = searched.flatMap((candidate) => catalogEntryValues(candidate, key));
      if (matches.length !== 1) {
        return fail(`${label} must declare catalog key ${key} exactly once.`);
      }
      return [key, unquoteYamlScalar(matches[0], `${label} catalog key ${key}`)];
    }),
  );
};

export const changedRelevantCatalogKeys = (baseSource, headSource) => {
  const baseValues = extractCatalogValues(baseSource, "base pnpm workspace manifest");
  const headValues = extractCatalogValues(headSource, "head pnpm workspace manifest");
  return RELEVANT_CATALOG_KEYS.filter((key) => baseValues.get(key) !== headValues.get(key));
};

export const qualifyChangedPaths = ({ paths, changedCatalogKeys = [] }) =>
  paths.flatMap((path) => {
    const reason = classifyReleasePath({ path, changedCatalogKeys });
    return reason === null ? [] : [{ path, reason }];
  });
