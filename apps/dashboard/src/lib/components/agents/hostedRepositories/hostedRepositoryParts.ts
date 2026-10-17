import type {
  GithubFallbackReason,
  HostedRepositoryRefusal,
  HostedRepositorySummary,
  HostedRepositoryToolPartType,
} from "@reintersect/database/agentTranscript";
import type { PartActivity, PartActivityIcon } from "$lib/components/agents/parts/activity";
import type { CodingLabelSegment } from "$lib/components/agents/parts/codingLabels";
import type { HostedRepositoryStep, HostedRepositoryToolPart } from "./types";
import { m } from "@reintersect/copy/messages";
import {
  CloneHostedRepositoryOutput,
  CreateHostedRepositoryOutput,
  HOSTED_REPOSITORY_TOOL_PART_TYPES,
  PullHostedRepositoryOutput,
  PushHostedRepositoryOutput,
} from "@reintersect/database/agentTranscript";
import { Match, Option, Schema } from "effect";
import { ALERT_ICON, BAN_ICON } from "$lib/components/agents/parts/activity";
import { subjectSegment, textSegment } from "$lib/components/agents/parts/codingLabels";
import { lowerFirst, ongoingLabel, settledLabel } from "$lib/components/agents/parts/sentence";

const HOSTED_TYPES: ReadonlySet<string> = new Set(HOSTED_REPOSITORY_TOOL_PART_TYPES);

const GITHUB_PAGE = "https://github.com/";

const SHORT_SHA = 7;

const GIT_ICON = { type: "git" } as const;

const ListedOutput = Schema.Struct({ repositories: Schema.Array(Schema.Unknown) });

const ACTIONS = {
  "tool-ListHostedRepositories": () => m.agents_activity_hosted_repository_action_list(),
  "tool-CreateHostedRepository": () => m.agents_activity_hosted_repository_action_create(),
  "tool-CloneHostedRepository": () => m.agents_activity_hosted_repository_action_clone(),
  "tool-PullHostedRepository": () => m.agents_activity_hosted_repository_action_pull(),
  "tool-PushHostedRepository": () => m.agents_activity_hosted_repository_action_push(),
} satisfies Record<HostedRepositoryToolPartType, () => string>;

const RUNNING = {
  "tool-ListHostedRepositories": () => m.agents_activity_hosted_repository_listing(),
  "tool-CreateHostedRepository": () => m.agents_activity_hosted_repository_creating(),
  "tool-CloneHostedRepository": () => m.agents_activity_hosted_repository_cloning(),
  "tool-PullHostedRepository": () => m.agents_activity_hosted_repository_pulling(),
  "tool-PushHostedRepository": () => m.agents_activity_hosted_repository_pushing(),
} satisfies Record<HostedRepositoryToolPartType, () => string>;

const GITHUB_FIX_REASONS = {
  "not-configured": () => m.agents_activity_hosted_repository_github_fix_not_configured(),
  "not-connected": () => m.agents_activity_hosted_repository_github_fix_not_connected(),
  "not-organization": () => m.agents_activity_hosted_repository_github_fix_not_organization(),
  "other-organization": () => m.agents_activity_hosted_repository_github_fix_other_organization(),
  "app-not-installed": () => m.agents_activity_hosted_repository_github_fix_app_not_installed(),
  suspended: () => m.agents_activity_hosted_repository_github_fix_suspended(),
  "missing-permission": () => m.agents_activity_hosted_repository_github_fix_missing_permission(),
  "selected-repositories": () =>
    m.agents_activity_hosted_repository_github_fix_selected_repositories(),
  unavailable: () => m.agents_activity_hosted_repository_github_fix_unavailable(),
} satisfies Record<GithubFallbackReason, () => string>;

const ICONS = {
  "tool-ListHostedRepositories": { type: "folderSearch" },
  "tool-CreateHostedRepository": GIT_ICON,
  "tool-CloneHostedRepository": GIT_ICON,
  "tool-PullHostedRepository": GIT_ICON,
  "tool-PushHostedRepository": { type: "upload" },
} satisfies Record<HostedRepositoryToolPartType, PartActivityIcon>;

export const isHostedRepositoryToolPart = (part: {
  readonly type: string;
}): part is HostedRepositoryToolPart => HOSTED_TYPES.has(part.type);

const repositoryName = ({ provider, url, name }: HostedRepositorySummary) =>
  provider === "github" && url?.startsWith(GITHUB_PAGE) ? url.slice(GITHUB_PAGE.length) : name;

const labelled = (icon: PartActivityIcon, labelParts: ReadonlyArray<CodingLabelSegment>) => ({
  icon,
  labelParts,
  label: labelParts.map(({ text }) => text).join(""),
});

const settled = (activity: PartActivity): HostedRepositoryStep => ({
  activity,
  refusal: undefined,
  githubFix: undefined,
});

const refused = (
  part: HostedRepositoryToolPart,
  refusal: HostedRepositoryRefusal,
): HostedRepositoryStep => ({
  activity: {
    icon: ALERT_ICON,
    label: m.agents_activity_hosted_repository_refused({ action: ACTIONS[part.type]() }),
  },
  refusal,
  githubFix: undefined,
});

type CreatedOutput = Extract<CreateHostedRepositoryOutput, { status: "created" }>;

const createdActivity = (output: CreatedOutput) => {
  const github = output.repository.provider === "github";
  const where = github
    ? m.agents_activity_hosted_repository_on_github_suffix()
    : m.agents_activity_hosted_repository_stored_suffix();

  return labelled(github ? { type: "github" } : GIT_ICON, [
    textSegment(m.agents_activity_hosted_repository_created_lead()),
    subjectSegment(repositoryName(output.repository)),
    textSegment(output.pushed ? where : m.agents_activity_hosted_repository_unpushed_suffix()),
  ]);
};

const githubFixOf = ({ repository, githubUnavailableReason, githubFix }: CreatedOutput) =>
  repository.provider === "code_storage" && githubUnavailableReason !== null
    ? {
        reason: GITHUB_FIX_REASONS[githubUnavailableReason](),
        url: githubFix?.url ?? undefined,
      }
    : undefined;

const createStep = (
  part: HostedRepositoryToolPart,
  output: CreateHostedRepositoryOutput,
): HostedRepositoryStep =>
  output.status === "refused"
    ? refused(part, output)
    : {
        activity: createdActivity(output),
        refusal: output.pushRefusal,
        githubFix: githubFixOf(output),
      };

const cloneStep = (part: HostedRepositoryToolPart, output: CloneHostedRepositoryOutput) => {
  if (output.status === "refused") return refused(part, output);

  const name = subjectSegment(repositoryName(output.repository));

  return settled(
    labelled(
      ICONS[part.type],
      Match.value(output.status).pipe(
        Match.when("cloned", () => [
          textSegment(m.agents_activity_hosted_repository_cloned_lead()),
          name,
          textSegment("."),
        ]),
        Match.when("initialized-empty", () => [
          textSegment(m.agents_activity_hosted_repository_opened_lead()),
          name,
          textSegment(m.agents_activity_hosted_repository_empty_suffix()),
        ]),
        Match.when("already-cloned", () => [
          name,
          textSegment(m.agents_activity_hosted_repository_already_cloned_suffix()),
        ]),
        Match.exhaustive,
      ),
    ),
  );
};

const pullStep = (part: HostedRepositoryToolPart, output: PullHostedRepositoryOutput) => {
  if (output.status === "refused") return refused(part, output);

  const name = subjectSegment(repositoryName(output.repository));

  return settled(
    labelled(
      ICONS[part.type],
      Match.value(output.status).pipe(
        Match.when("fast-forwarded", () => [
          textSegment(m.agents_activity_hosted_repository_pulled_lead()),
          name,
          textSegment("."),
        ]),
        Match.when("up-to-date", () => [
          name,
          textSegment(m.agents_activity_hosted_repository_up_to_date_suffix()),
        ]),
        Match.when("diverged", () => [
          name,
          textSegment(m.agents_activity_hosted_repository_diverged_suffix()),
        ]),
        Match.when("remote-empty", () => [
          name,
          textSegment(m.agents_activity_hosted_repository_nothing_to_pull_suffix()),
        ]),
        Match.exhaustive,
      ),
    ),
  );
};

const pushStep = (part: HostedRepositoryToolPart, output: PushHostedRepositoryOutput) => {
  if (output.status === "refused") return refused(part, output);

  const name = subjectSegment(repositoryName(output.repository));

  return settled(
    labelled(
      ICONS[part.type],
      output.status === "pushed"
        ? [
            textSegment(m.agents_activity_hosted_repository_pushed_lead()),
            subjectSegment(output.headSha.slice(0, SHORT_SHA)),
            textSegment(m.agents_activity_hosted_repository_pushed_to()),
            name,
            textSegment("."),
          ]
        : [name, textSegment(m.agents_activity_hosted_repository_already_pushed_suffix())],
    ),
  );
};

const listStep = (part: HostedRepositoryToolPart, count: number) =>
  settled({
    icon: ICONS[part.type],
    label: settledLabel(
      count === 0
        ? m.agents_activity_hosted_repository_found_none()
        : m.agents_activity_hosted_repository_found({ count }),
    ),
  });

const decoded = <A, I>(schema: Schema.Schema<A, I>, part: HostedRepositoryToolPart) =>
  Schema.decodeUnknownOption(schema)(part.output);

const settledStep = (part: HostedRepositoryToolPart) =>
  Match.value(part.type).pipe(
    Match.when("tool-ListHostedRepositories", () =>
      Option.map(decoded(ListedOutput, part), ({ repositories }) =>
        listStep(part, repositories.length),
      ),
    ),
    Match.when("tool-CreateHostedRepository", () =>
      Option.map(decoded(CreateHostedRepositoryOutput, part), (output) => createStep(part, output)),
    ),
    Match.when("tool-CloneHostedRepository", () =>
      Option.map(decoded(CloneHostedRepositoryOutput, part), (output) => cloneStep(part, output)),
    ),
    Match.when("tool-PullHostedRepository", () =>
      Option.map(decoded(PullHostedRepositoryOutput, part), (output) => pullStep(part, output)),
    ),
    Match.when("tool-PushHostedRepository", () =>
      Option.map(decoded(PushHostedRepositoryOutput, part), (output) => pushStep(part, output)),
    ),
    Match.exhaustive,
  );

const failedStep = (part: HostedRepositoryToolPart) =>
  settled({
    icon: ALERT_ICON,
    label: m.agents_activity_coding_failed({ action: ACTIONS[part.type]() }),
  });

export const hostedRepositoryStepOf = (part: HostedRepositoryToolPart): HostedRepositoryStep => {
  if (part.stopped === true) {
    return settled({
      icon: BAN_ICON,
      label: settledLabel(
        `${m.agents_activity_step_stopped_lead()}${lowerFirst(RUNNING[part.type]())}`,
      ),
    });
  }
  if (part.state === "output-denied") {
    return settled({
      icon: BAN_ICON,
      label: m.agents_activity_coding_declined({ action: ACTIONS[part.type]() }),
    });
  }
  if (part.state === "output-error") return failedStep(part);
  if (part.state !== "output-available" || part.preliminary === true) {
    return settled({ icon: ICONS[part.type], label: ongoingLabel(RUNNING[part.type]()) });
  }

  return Option.getOrElse(settledStep(part), () => failedStep(part));
};
