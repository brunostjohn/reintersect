import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ReferenceIdentity, ReferenceProvider } from "./types";
import { m } from "@reintersect/copy/messages";
import { parseGithubReferenceUrl } from "@reintersect/effect/schema/externalReferences";
import { githubSlashCommand } from "#svelte/editor/suggestions/slashMenu/github.ts";
import GithubIcon from "#svelte/nodes/externalReference/GithubIcon.svelte";
import { GithubBlockBody } from "#svelte/nodes/referenceBlock/bodies/index.ts";
import GithubCard from "./GithubCard.svelte";
import GithubChipIcon from "./GithubChipIcon.svelte";

const GITHUB_TYPE_LABELS = {
  repository: m.common_labels_repository_noun(),
  pull_request: m.editor_references_github_type_pull_request(),
  issue: m.editor_references_github_type_issue(),
  file: m.editor_references_github_type_file(),
  workflow: m.editor_references_github_type_workflow(),
  run: m.editor_references_github_type_run(),
  job: m.editor_references_github_type_job(),
} as const;

const githubDetails = (details: ExternalReferenceDetails) =>
  details.provider === "github" ? details : undefined;

const githubFileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

const githubChipLabel = (url: string, identifier: string) => {
  const target = parseGithubReferenceUrl(url);

  return target?.kind === "file" ? githubFileName(target.path) : identifier;
};

export const githubReferenceProvider: ReferenceProvider = {
  label: m.editor_references_github_provider_label(),
  Icon: GithubIcon,
  ChipIcon: GithubChipIcon,
  Card: GithubCard,
  Block: GithubBlockBody,
  typeLabel: (attrs) => {
    const target = parseGithubReferenceUrl(attrs.url);

    return target ? GITHUB_TYPE_LABELS[target.kind] : m.editor_references_github_type_reference();
  },
  detailLabel: (details) => {
    const github = githubDetails(details);
    if (!github) return "";
    if (github.kind === "repository") return `${github.owner}/${github.repo}`;
    if (github.kind === "run")
      return `${github.workflowName ?? m.editor_references_github_run_fallback()} #${github.runNumber}`;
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
    connectAction: m.editor_references_github_settings_connect_action(),
    connectPurpose: m.editor_references_github_settings_connect_purpose(),
    adminRequired: m.editor_references_github_settings_admin_required(),
    rateLimited: m.editor_references_github_rate_limited(),
  },
  cardCopy: () => ({
    objectName: m.editor_references_github_object_name(),
    inaccessible: m.editor_references_github_inaccessible(),
    removed: m.editor_references_github_removed(),
    removedSettings: false,
  }),
  slashCommand: githubSlashCommand,
};
