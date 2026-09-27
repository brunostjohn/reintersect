import { execFileSync } from "node:child_process";
import { appendFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  analyzeMeilisearchImpact,
  formatMeilisearchImpactComment,
} from "./meilisearch-impact-analysis.mjs";

const DEFINITION_PATH = "packages/effect/src/types/meilisearch-index-definitions.json";
const DOCUMENT_BUILDER_PATHS = {
  agentConversations: "apps/background-jobs/src/jobs/meilisearch/agentConversationDocuments.ts",
  agentMessages: "apps/background-jobs/src/jobs/meilisearch/agentConversationMessageDocuments.ts",
  assets: "apps/background-jobs/src/jobs/meilisearch/assetDocuments.ts",
  assetParts: "apps/background-jobs/src/jobs/meilisearch/assetPartDocuments.ts",
  circles: "apps/background-jobs/src/jobs/meilisearch/circleDocuments.ts",
  comments: "apps/background-jobs/src/jobs/meilisearch/commentDocuments.ts",
  decisions: "apps/background-jobs/src/jobs/meilisearch/decisionDocuments.ts",
  links: "apps/background-jobs/src/jobs/meilisearch/linkDocuments.ts",
  members: "apps/background-jobs/src/jobs/meilisearch/memberDocuments.ts",
  memories: "apps/background-jobs/src/jobs/meilisearch/memoryDocuments.ts",
  posts: "apps/background-jobs/src/jobs/meilisearch/postDocuments.ts",
};

const fail = (message) => {
  throw new Error(message);
};

const assertGitSha = (sha, label) => {
  if (!/^[0-9a-f]{40,64}$/u.test(sha)) fail(`${label} must be a full Git commit SHA.`);
};

const readOptionalFileAt = (sha, path) => {
  try {
    return execFileSync("git", ["show", `${sha}:${path}`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "status" in error && error.status === 128) {
      return undefined;
    }
    throw error;
  }
};

const readDocumentBuilderSourcesAt = (sha) =>
  Object.fromEntries(
    Object.entries(DOCUMENT_BUILDER_PATHS).map(([indexName, path]) => [
      indexName,
      readOptionalFileAt(sha, path),
    ]),
  );

const writeWorkflowOutputs = async (values) => {
  const delimiter = "MEILISEARCH_IMPACT_COMMENT_EOF";
  const content = `changed=${values.changed}\ncomment<<${delimiter}\n${values.comment}\n${delimiter}\n`;
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: GitHub Actions defines this output file.
  const outputPath = process.env.GITHUB_OUTPUT;
  if (outputPath === undefined || outputPath.length === 0) {
    process.stdout.write(content);
    return;
  }
  await appendFile(outputPath, content);
};

export const runCli = async (argv) => {
  const [command, baseSha, headSha] = argv;
  if (
    command !== "check-pr" ||
    baseSha === undefined ||
    headSha === undefined ||
    argv.length !== 3
  ) {
    return fail("Usage: meilisearch-impact.mjs check-pr <base-sha> <head-sha>");
  }
  assertGitSha(baseSha, "base SHA");
  assertGitSha(headSha, "head SHA");
  const impact = analyzeMeilisearchImpact({
    baseDocumentBuilderSources: readDocumentBuilderSourcesAt(baseSha),
    baseSource: readOptionalFileAt(baseSha, DEFINITION_PATH),
    headDocumentBuilderSources: readDocumentBuilderSourcesAt(headSha),
    headSource: readOptionalFileAt(headSha, DEFINITION_PATH),
  });
  await writeWorkflowOutputs({
    changed: impact.changed,
    comment: impact.changed ? formatMeilisearchImpactComment(impact) : "",
  });
};

const isMainModule =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMainModule) {
  try {
    await runCli(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(
      `${error instanceof Error ? error.message : "Meilisearch impact check failed."}\n`,
    );
    process.exitCode = 1;
  }
}
