import type {
  ExternalReferenceDetails,
  GithubReferenceDetails,
  GranolaReferenceDetails,
  LinearCycleDetails,
  LinearProjectDetails,
  LinearReferenceDetails,
  ReintersectReferenceDetails,
  WebReferenceDetails,
} from "@reintersect/effect/schema";
import type { ReferenceContextBody, ReferenceContextContent } from "#referenceContext/types";
import { Array, Match, Option, pipe, String } from "effect";
import { REFERENCE_CONTEXT_ITEM_TEXT_MAX_CHARS } from "#referenceContext/config";
import { quoteSourceText } from "#referenceContext/quote";

const REFERENCE_CONTEXT_EXCERPT_MAX_CHARS = 1200;

const ISO_DAY_LENGTH = 10;

export const NO_CONTENT: ReferenceContextContent = { facts: [], quotable: false, text: null };

const present = (value: string | null | undefined) =>
  pipe(Option.fromNullable(value), Option.map(String.trim), Option.filter(String.isNonEmpty));

const fact = (label: string, value: string | null | undefined) =>
  Option.map(present(value), (text) => `${label}: ${text}`);

const listFact = (label: string, values: ReadonlyArray<string | null> | undefined) =>
  fact(label, pipe(values ?? [], Array.filterMap(present), Array.join(", ")));

const words = (value: string | null | undefined) => value?.replaceAll("_", " ");

const day = (value: string | null | undefined) => value?.slice(0, ISO_DAY_LENGTH);

const percent = (value: number | null) =>
  value === null ? null : `${Math.round(value * 100)}% done`;

const capped = (text: string, max: number) => text.slice(0, max).trimEnd();

const excerpt = (value: string | null | undefined) =>
  pipe(
    present(value),
    Option.map((text) => capped(text, REFERENCE_CONTEXT_EXCERPT_MAX_CHARS)),
    Option.getOrNull,
  );

const sourceText = (value: string | null | undefined) =>
  pipe(
    present(value),
    Option.map(quoteSourceText),
    Option.filter(String.isNonEmpty),
    Option.map((text) => capped(text, REFERENCE_CONTEXT_ITEM_TEXT_MAX_CHARS)),
  );

const content = (facts: ReadonlyArray<Option.Option<string>>, text: string | null = null) => ({
  facts: Array.getSomes(facts),
  quotable: false,
  text,
});

const labelNames = (labels: ReadonlyArray<{ readonly name: string }> | undefined) =>
  Array.map(labels ?? [], ({ name }) => name);

const githubContent = (details: GithubReferenceDetails) =>
  Match.value(details).pipe(
    Match.discriminatorsExhaustive("kind")({
      pull_request: (pr) =>
        content(
          [
            fact("repository", `${pr.owner}/${pr.repo}`),
            fact("state", pr.state === "open" && pr.draft === true ? "draft" : pr.state),
            fact("review", words(pr.reviewDecision)),
            listFact("labels", labelNames(pr.labels)),
            fact("author", pr.author),
            fact("base branch", pr.baseBranch),
            fact("head branch", pr.headBranch),
          ],
          excerpt(pr.description),
        ),
      issue: (issue) =>
        content(
          [
            fact("repository", `${issue.owner}/${issue.repo}`),
            listFact("state", [issue.state, words(issue.stateReason) ?? null]),
            listFact("labels", labelNames(issue.labels)),
            listFact("assignees", issue.assignees),
            fact("author", issue.author),
          ],
          excerpt(issue.description),
        ),
      run: (run) =>
        content([
          fact("workflow", run.workflowName),
          fact("branch", run.headBranch),
          fact("result", words(run.conclusion ?? run.status)),
          fact(
            "failed step",
            pipe(
              Array.findFirst(run.jobs, ({ failedStep }) => failedStep !== null),
              Option.flatMapNullable(({ failedStep }) => failedStep),
              Option.getOrNull,
            ),
          ),
        ]),
      job: (job) =>
        content([
          fact("job", job.title),
          fact("workflow", job.workflowName),
          fact("result", words(job.conclusion ?? job.status)),
          fact("failed step", job.failedStep),
        ]),
      repository: (repository) =>
        content(
          [fact("description", repository.description), fact("language", repository.language)],
          excerpt(repository.readmeExcerpt),
        ),
      file: (file) => content([fact("path", file.path), fact("language", file.language)]),
      workflow: (workflow) =>
        content([fact("path", workflow.path), fact("state", words(workflow.state))]),
    }),
  );

const linearProjectContent = (project: LinearProjectDetails) =>
  content([
    fact("state", project.state),
    fact("progress", percent(project.progress)),
    fact("start date", project.startDate),
    fact("target date", project.targetDate),
    fact("lead", project.lead),
  ]);

const linearCycleContent = (cycle: LinearCycleDetails) =>
  content([
    fact("team", cycle.team),
    fact("progress", percent(cycle.progress)),
    fact("starts", day(cycle.startsAt)),
    fact("ends", day(cycle.endsAt)),
  ]);

const cycleName = ({ name, number }: NonNullable<LinearReferenceDetails["cycle"]>) =>
  name ?? `cycle ${number}`;

const linearIssueContent = (issue: LinearReferenceDetails) =>
  content(
    [
      fact("identifier", issue.identifier),
      fact("status", issue.status),
      fact("assignee", issue.assignee),
      fact("project", issue.project),
      fact("cycle", Option.getOrNull(Option.map(Option.fromNullable(issue.cycle), cycleName))),
      fact("priority", issue.priority),
      fact("due date", issue.dueDate),
    ],
    excerpt(issue.description),
  );

const linearContent = (
  details: LinearProjectDetails | LinearCycleDetails | LinearReferenceDetails,
) => {
  if (details.kind === "project") return linearProjectContent(details);
  if (details.kind === "cycle") return linearCycleContent(details);

  return linearIssueContent(details);
};

const granolaContent = (note: GranolaReferenceDetails) => {
  const text = Option.getOrNull(sourceText(note.description));

  return {
    facts: Array.getSomes([
      fact("date", day(note.startedAt)),
      listFact(
        "attendees",
        Array.map(note.attendees ?? [], ({ name }) => name),
      ),
      listFact("folder", note.folderNames),
    ]),
    quotable: text !== null,
    text,
  };
};

const webContent = (page: WebReferenceDetails, body: Option.Option<ReferenceContextBody>) => {
  const bodyText = Option.flatMap(body, ({ text }) => sourceText(text));

  return {
    facts: Array.getSomes([
      fact("site", page.siteName ?? page.host),
      fact("author", page.author),
      fact("published", day(page.publishedAt)),
    ]),
    quotable: Option.isSome(bodyText),
    text: Option.getOrElse(bodyText, () => Option.getOrNull(sourceText(page.description))),
  };
};

const reintersectContent = (details: ReintersectReferenceDetails) => {
  if (details.access === "restricted") return NO_CONTENT;

  return Match.value(details).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: (post) =>
        content(
          [
            fact("circle", post.circleName),
            fact("author", post.authorName),
            fact("settled", post.decision?.title),
          ],
          excerpt(post.description),
        ),
      message: (message) =>
        content(
          [
            fact("circle", message.circleName),
            fact("author", message.authorName),
            fact("sent", day(message.createdAt)),
          ],
          excerpt(message.title),
        ),
      decision: (decision) =>
        content(
          [
            fact("status", decision.status),
            listFact("owners", decision.ownerNames),
            fact("decided by", decision.resolvedByName),
            fact("decided on", day(decision.decidedAt)),
          ],
          excerpt(decision.outcome ?? decision.description),
        ),
      agent: (agent) => content([], excerpt(agent.summary ?? agent.description)),
      call: () => NO_CONTENT,
      story: (story) =>
        content(
          [
            fact("phase", story.phase),
            fact("dismissed", story.dismissed ? "yes" : null),
            fact("archived", story.archived ? "yes" : null),
            fact("last activity", day(story.lastActivityAt)),
          ],
          excerpt(story.whereStands),
        ),
      person: (person) => content([fact("role", person.subtitle)]),
      circle: (circle) =>
        content([fact("visibility", circle.visibility)], excerpt(circle.description)),
    }),
  );
};

export const detailsContent = (
  details: ExternalReferenceDetails,
  body: Option.Option<ReferenceContextBody>,
) =>
  Match.value(details).pipe(
    Match.discriminatorsExhaustive("provider")({
      github: githubContent,
      linear: linearContent,
      granola: granolaContent,
      web: (page) => webContent(page, body),
      reintersect: reintersectContent,
      integration: () => NO_CONTENT,
    }),
  );
