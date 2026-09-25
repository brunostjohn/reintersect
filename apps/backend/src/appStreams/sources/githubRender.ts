import type {
  GithubIssueCommentEventSchema,
  GithubIssuesEventSchema,
  GithubPullRequestEventSchema,
  GithubPullRequestReviewEventSchema,
  GithubPushEventSchema,
  GithubReleaseEventSchema,
  GithubWorkflowRunEventSchema,
} from "./githubPayload";
import { Array, Match, Option, pipe, String } from "effect";
import { markdownLink } from "./mrkdwn";

export interface GithubRendered {
  readonly threadKey: string;
  readonly title: string;
  readonly markdown: string;
}

interface GithubUser {
  readonly login: string;
}

const BODY_MAX_LENGTH = 4000;
const PUSH_MAX_COMMITS = 10;
const SHORT_SHA_LENGTH = 7;

const clip = (text: string) => {
  const trimmed = text.trim();

  if (trimmed.length <= BODY_MAX_LENGTH) return trimmed;

  return `${trimmed
    .slice(0, BODY_MAX_LENGTH)
    .replace(/\s+\S*$/, "")
    .trimEnd()}…`;
};

const paragraphs = (parts: ReadonlyArray<string>) =>
  pipe(parts, Array.filter(String.isNonEmpty), Array.join("\n\n"));

const withBody = (lead: string, body: string | null | undefined) =>
  paragraphs([lead, clip(body ?? "")]);

const actorOf = (specific: GithubUser | null | undefined, sender: GithubUser) =>
  (specific ?? sender).login;

const shortSha = (sha: string) => sha.slice(0, SHORT_SHA_LENGTH);

const firstLine = (text: string) => pipe(text, String.split("\n"), Array.headNonEmpty).trim();

export const renderPullRequest = ({
  action,
  repository,
  sender,
  pull_request: pr,
  requested_reviewer,
  requested_team,
}: typeof GithubPullRequestEventSchema.Type) =>
  Match.value(action).pipe(
    Match.when("opened", () =>
      Option.some(
        withBody(
          `**${sender.login}** opened ${markdownLink(`#${pr.number}`, pr.html_url)} · \`${pr.head.ref}\` → \`${pr.base.ref}\``,
          pr.body,
        ),
      ),
    ),
    Match.when("closed", () =>
      Option.some(
        pr.merged
          ? `Merged by **${actorOf(pr.merged_by, sender)}** into \`${pr.base.ref}\``
          : `Closed by **${sender.login}**`,
      ),
    ),
    Match.when("reopened", () => Option.some(`Reopened by **${sender.login}**`)),
    Match.when("ready_for_review", () =>
      Option.some(`Marked ready for review by **${sender.login}**`),
    ),
    Match.when("review_requested", () =>
      pipe(
        Option.fromNullable(requested_reviewer),
        Option.map((reviewer) => reviewer.login),
        Option.orElse(() =>
          pipe(
            Option.fromNullable(requested_team),
            Option.map((team) => team.name),
          ),
        ),
        Option.map((name) => `Review requested from **${name}**`),
      ),
    ),
    Match.orElse(() => Option.none<string>()),
    Option.map((markdown) => ({
      threadKey: `${repository.full_name}#${pr.number}`,
      title: `#${pr.number} ${pr.title}`,
      markdown,
    })),
  );

const reviewVerb = (state: string) =>
  Match.value(state.toLowerCase()).pipe(
    Match.when("approved", () => "approved"),
    Match.when("changes_requested", () => "requested changes on"),
    Match.orElse(() => "reviewed"),
  );

export const renderPullRequestReview = ({
  action,
  repository,
  sender,
  pull_request: pr,
  review,
}: typeof GithubPullRequestReviewEventSchema.Type) =>
  Option.liftPredicate(
    {
      threadKey: `${repository.full_name}#${pr.number}`,
      title: `#${pr.number} ${pr.title}`,
      markdown: withBody(
        `**${actorOf(review.user, sender)}** ${reviewVerb(review.state)} ${markdownLink(`#${pr.number}`, review.html_url)}`,
        review.body,
      ),
    },
    () => action === "submitted",
  );

export const renderIssue = ({
  action,
  repository,
  sender,
  issue,
}: typeof GithubIssuesEventSchema.Type) =>
  Match.value(action).pipe(
    Match.when("opened", () =>
      Option.some(
        withBody(
          `**${sender.login}** opened ${markdownLink(`#${issue.number}`, issue.html_url)}`,
          issue.body,
        ),
      ),
    ),
    Match.when("closed", () => Option.some(`Closed by **${sender.login}**`)),
    Match.when("reopened", () => Option.some(`Reopened by **${sender.login}**`)),
    Match.orElse(() => Option.none<string>()),
    Option.map((markdown) => ({
      threadKey: `${repository.full_name}#${issue.number}`,
      title: `#${issue.number} ${issue.title}`,
      markdown,
    })),
  );

export const renderIssueComment = ({
  action,
  repository,
  sender,
  issue,
  comment,
}: typeof GithubIssueCommentEventSchema.Type) =>
  Option.liftPredicate(
    {
      threadKey: `${repository.full_name}#${issue.number}`,
      title: `#${issue.number} ${issue.title}`,
      markdown: withBody(
        `**${actorOf(comment.user, sender)}** ${markdownLink("commented", comment.html_url)}:`,
        comment.body,
      ),
    },
    () => action === "created",
  );

export const renderRelease = ({
  action,
  repository,
  sender,
  release,
}: typeof GithubReleaseEventSchema.Type) =>
  Option.liftPredicate(
    {
      threadKey: `release:${repository.full_name}@${release.tag_name}`,
      title: `${repository.full_name} ${release.name?.trim() || release.tag_name}`,
      markdown: clip(release.body ?? "") || `Published by **${actorOf(release.author, sender)}**`,
    },
    () => action === "published",
  );

export const renderWorkflowRun = ({
  action,
  repository,
  workflow_run: run,
  workflow,
}: typeof GithubWorkflowRunEventSchema.Type) =>
  pipe(
    Option.all({
      name: pipe(
        Option.fromNullable(workflow?.name),
        Option.orElse(() => Option.fromNullable(run.name)),
      ),
      branch: Option.fromNullable(run.head_branch),
      conclusion: Option.fromNullable(run.conclusion),
    }),
    Option.filter(({ conclusion }) => action === "completed" && conclusion !== "skipped"),
    Option.map(({ name, branch, conclusion }) => ({
      threadKey: `workflow:${repository.full_name}:${name}:${branch}`,
      title: `${name} on ${branch}`,
      markdown: `**${conclusion}** · ${markdownLink(`run #${run.run_number}`, run.html_url)} · \`${shortSha(run.head_sha)}\``,
    })),
  );

export const renderPush = ({ repository, ref, commits }: typeof GithubPushEventSchema.Type) =>
  pipe(
    Option.fromNullable(repository.default_branch),
    Option.filter(
      (branch) => ref === `refs/heads/${branch}` && Array.isNonEmptyReadonlyArray(commits),
    ),
    Option.map((branch) => ({
      threadKey: `push:${repository.full_name}:${branch}`,
      title: `Pushes to ${branch}`,
      markdown: pipe(
        commits,
        Array.take(PUSH_MAX_COMMITS),
        Array.map(
          (commit) =>
            `- ${markdownLink(`\`${shortSha(commit.id)}\``, commit.url)} ${firstLine(commit.message)} · ${commit.author.name}`,
        ),
        Array.join("\n"),
      ),
    })),
  );
