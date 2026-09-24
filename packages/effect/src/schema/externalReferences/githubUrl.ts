const GITHUB_URL_MAX_LENGTH = 4096;
const GITHUB_OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const GITHUB_REPOSITORY_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;
const GITHUB_WORKFLOW_FILENAME_PATTERN = /^[A-Za-z0-9._-]{1,251}\.(?:yml|yaml)$/i;
const GITHUB_WORKFLOW_ID_PATTERN = /^[1-9][0-9]*$/;
const GITHUB_POSITIVE_INTEGER_PATTERN = /^[1-9][0-9]*$/;
const GITHUB_FILE_REF_PATTERN = /^[A-Za-z0-9._-]{1,255}$/;
const GITHUB_FILE_PATH_PATTERN = /^[A-Za-z0-9._\-/~!$&'()*+,;=:@]{1,1024}$/;

const parsePositiveInteger = (value: string) => {
  if (!GITHUB_POSITIVE_INTEGER_PATTERN.test(value)) return;

  const number = Number(value);
  return Number.isSafeInteger(number) ? number : undefined;
};

const isGithubOwner = (value: string) => GITHUB_OWNER_PATTERN.test(value);
const isGithubRepository = (value: string) =>
  GITHUB_REPOSITORY_PATTERN.test(value) && value !== "." && value !== "..";
const isGithubWorkflowId = (value: string) =>
  GITHUB_WORKFLOW_ID_PATTERN.test(value)
    ? parsePositiveInteger(value) !== undefined
    : GITHUB_WORKFLOW_FILENAME_PATTERN.test(value) && value !== "." && value !== "..";

const parseGithubRunPath = (path: string) => {
  const match = /^actions\/runs\/([1-9][0-9]*)(?:\/(attempts|job)\/([1-9][0-9]*))?$/.exec(path);
  if (!match) return;

  const [, run, detailKind, detail] = match;
  const runId = parsePositiveInteger(run ?? "");
  if (runId === undefined) return;
  if (!detailKind) return { kind: "run" as const, runId, suffix: `/${path}` };

  const detailId = parsePositiveInteger(detail ?? "");
  if (detailId === undefined) return;
  if (detailKind === "attempts")
    return { kind: "run" as const, runId, attempt: detailId, suffix: `/${path}` };

  return { kind: "job" as const, runId, jobId: detailId, suffix: `/${path}` };
};

const parseGithubFilePath = (path: string) => {
  const match = /^blob\/([^/]+)\/(.+)$/.exec(path);
  if (!match) return;

  const [, ref, filePath] = match;
  if (!(ref && filePath)) return;
  if (!(GITHUB_FILE_REF_PATTERN.test(ref) && ref !== "." && ref !== "..")) return;
  if (!GITHUB_FILE_PATH_PATTERN.test(filePath)) return;

  return { kind: "file" as const, ref, path: filePath, suffix: `:${filePath}` };
};

const parseGithubResourcePath = (path: string) => {
  if (!path) return { kind: "repository" as const, suffix: "" };

  const pull = /^pull\/([1-9][0-9]*)(?:\/(?:files|commits|checks))?$/.exec(path);
  if (pull) {
    const [, numberText] = pull;
    const number = parsePositiveInteger(numberText ?? "");
    if (number === undefined) return;

    return { kind: "pull_request" as const, number, suffix: `#${number}` };
  }

  const issue = /^issues\/([1-9][0-9]*)$/.exec(path);
  if (issue) {
    const [, numberText] = issue;
    const number = parsePositiveInteger(numberText ?? "");
    if (number === undefined) return;

    return { kind: "issue" as const, number, suffix: `#${number}` };
  }

  const file = parseGithubFilePath(path);
  if (file) return file;

  const workflow = /^actions\/workflows\/([^/]+)$/.exec(path);
  if (workflow) {
    const [, workflowId] = workflow;
    if (!(workflowId && isGithubWorkflowId(workflowId))) return;

    return { kind: "workflow" as const, workflowId, suffix: `/${path}` };
  }

  return parseGithubRunPath(path);
};

export const parseGithubReferenceUrl = (value: string) => {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: URL parsing must reject characters that URL normalizes away.
  if (/[\\\u0000-\u0020\u007f-\u009f]/.test(value) || value.length > GITHUB_URL_MAX_LENGTH) return;
  if (!/^https:\/\/github\.com\//i.test(value)) return;

  const [rawPath = ""] = value.slice("https://github.com/".length).split(/[?#]/, 1);
  if (/%(?:2e|2f|5c)/i.test(rawPath) || /(?:^|\/)\.\.?(?:\/|$)/.test(rawPath)) return;

  try {
    const url = new URL(value);
    const pathname = url.pathname.endsWith("/") ? url.pathname.slice(0, -1) : url.pathname;
    if (
      url.protocol !== "https:" ||
      url.hostname !== "github.com" ||
      url.port ||
      url.username ||
      url.password ||
      pathname.includes("%") ||
      pathname.endsWith("/") ||
      pathname.includes("//")
    )
      return;

    const [owner, repo, ...resourcePath] = pathname.slice(1).split("/");
    if (!(owner && repo && isGithubOwner(owner) && isGithubRepository(repo))) return;

    const parsed = parseGithubResourcePath(resourcePath.join("/"));
    if (!parsed) return;

    const { suffix, ...resource } = parsed;
    url.search = "";

    return {
      ...resource,
      provider: "github" as const,
      owner,
      repo,
      identifier: `${owner}/${repo}${suffix}`,
      url: url.toString(),
    };
  } catch {
    return;
  }
};
