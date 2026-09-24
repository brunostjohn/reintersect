import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ReferenceIdentity, ReferenceProvider } from "./types";
import { parseGithubReferenceUrl } from "@reintersect/effect/schema/externalReferences";
import { githubSlashCommand } from "#svelte/editor/suggestions/slashMenu/github.ts";
import GithubIcon from "#svelte/nodes/externalReference/GithubIcon.svelte";
import GithubCard from "./GithubCard.svelte";
import GithubChipIcon from "./GithubChipIcon.svelte";

const GITHUB_TYPE_LABELS = {
  repository: "repository",
  pull_request: "pull request",
  issue: "issue",
  file: "file",
  workflow: "workflow",
  run: "run",
  job: "job",
} as const;

const githubDetails = (details: ExternalReferenceDetails) =>
  details.provider === "github" ? details : undefined;

const githubFileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

const githubChipLabel = (url: string, identifier: string) => {
  const target = parseGithubReferenceUrl(url);

  return target?.kind === "file" ? githubFileName(target.path) : identifier;
};

export const githubReferenceProvider: ReferenceProvider = {
  label: "GitHub",
  Icon: GithubIcon,
  ChipIcon: GithubChipIcon,
  Card: GithubCard,
  typeLabel: (attrs) => {
    const target = parseGithubReferenceUrl(attrs.url);

    return target ? GITHUB_TYPE_LABELS[target.kind] : "reference";
  },
  detailLabel: (details) => {
    const github = githubDetails(details);
    if (!github) return "";
    if (github.kind === "repository") return `${github.owner}/${github.repo}`;
    if (github.kind === "run") return `${github.workflowName ?? "Run"} #${github.runNumber}`;
    if (github.kind === "file") return githubFileName(github.path);

    return github.title;
  },
  detailIdentity: (details): ReferenceIdentity => {
    const github = githubDetails(details);

    return {
      identifier: github?.identifier ?? "",
      url: github?.url,
      title: github?.kind === "file" ? github.path : githubReferenceProvider.detailLabel(details),
    };
  },
  chip: ({ attrs }) => ({
    text: attrs.title ?? githubChipLabel(attrs.url, attrs.identifier),
    pill: undefined,
  }),
  settingsCopy: {
    connectAction: "Connect or reconnect GitHub in workspace settings",
    connectPurpose: "to view this reference.",
    adminRequired: "Ask a workspace admin to connect or reconnect GitHub to view this reference.",
    rateLimited: "GitHub request limit reached",
  },
  cardCopy: {
    objectName: "Reference",
    inaccessible: "This reference isn’t available through this workspace’s GitHub connection.",
    removed: "This reference is no longer available in GitHub.",
    removedSettings: false,
  },
  slashCommand: githubSlashCommand,
};
