import type { GithubPullRequestText } from "@reintersect/effect/services/githubCommentAuthors";
import { groundQuote } from "@reintersect/agent-memory/extraction";
import { parseGithubPullRequestRef } from "@reintersect/effect/schema";
import { Array, HashMap, Option, Record } from "effect";

export const GITHUB_MACHINE_AUTHOR_NAMES = [
  "Graphite Automations",
  "graphite-app",
  "github-actions",
  "socket-security",
  "blacksmith-sh",
  "coderabbitai",
] as const;

const BOT_LOGIN = /[\w-]\[bot\]/iu;

const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/gu;

const WHITESPACE_RUN = /\s+/gu;

const MACHINE_AUTHOR_NAME = new RegExp(
  `(?<![\\w-])(?:${Array.map(GITHUB_MACHINE_AUTHOR_NAMES, (name) =>
    name.replace(REGEX_SPECIAL, "\\$&").replace(WHITESPACE_RUN, "\\s+"),
  ).join("|")})(?![\\w-])`,
  "iu",
);

const GITHUB_COMMENT_EVENT = /^comment:(\d+)(?::edited:.+)?$/u;

const GITHUB_REVIEW_EVENT = /^review:(\d+)$/u;

const GITHUB_IMPORT_EVENT = /^backfill:(.+)$/u;

const GITHUB_DESCRIPTION_EVENT = /^(?:opened|merged|edited:.+)$/u;

export const GITHUB_BOT_TYPE = "Bot";

export const MEMORY_PATHS = [
  "machine",
  "machine_deleted_named",
  "machine_deleted_redescribed",
  "deleted_unknown",
  "unknown",
  "human",
] as const;

export type MemoryPath = (typeof MEMORY_PATHS)[number];

const RETRACTED_PATHS: ReadonlyArray<MemoryPath> = [
  "machine",
  "machine_deleted_named",
  "machine_deleted_redescribed",
];

export type GithubSourceVerdict =
  | { readonly verdict: "machine"; readonly name: string | null }
  | { readonly verdict: "human" | "unknown" | "deleted" };

export type GithubSourceVerdicts = Readonly<Record<string, GithubSourceVerdict>>;

export type ImportVerdict =
  | { readonly verdict: "machine"; readonly name: string | null }
  | { readonly verdict: "human" | "unknown" };

export type ImportVerdictKind = ImportVerdict["verdict"];

export const HUMAN_VERDICT = { verdict: "human" } satisfies GithubSourceVerdict;

export const UNKNOWN_VERDICT = { verdict: "unknown" } satisfies GithubSourceVerdict;

export const DELETED_VERDICT = { verdict: "deleted" } satisfies GithubSourceVerdict;

export type GithubPullRequestTexts = HashMap.HashMap<string, Option.Option<GithubPullRequestText>>;

interface SourceProvenance {
  readonly memoryId: string;
  readonly sourceKind: string;
  readonly externalRef: string | null;
  readonly eventId: string | null;
  readonly quote: string | null;
  readonly authorMemberId: string | null;
}

const sourceEvent = (eventId: string) =>
  Option.fromNullable(GITHUB_COMMENT_EVENT.exec(eventId)).pipe(
    Option.map(([, id]) => ({ kind: "comment" as const, id })),
    Option.orElse(() =>
      Option.map(Option.fromNullable(GITHUB_REVIEW_EVENT.exec(eventId)), ([, id]) => ({
        kind: "review" as const,
        id,
      })),
    ),
    Option.orElse(() =>
      Option.map(Option.fromNullable(GITHUB_IMPORT_EVENT.exec(eventId)), ([, id]) => ({
        kind: "import" as const,
        id,
      })),
    ),
    Option.orElse(() =>
      Option.map(Option.fromNullable(GITHUB_DESCRIPTION_EVENT.exec(eventId)), ([id]) => ({
        kind: "description" as const,
        id,
      })),
    ),
  );

interface SourceKeyOptions {
  readonly event: Option.Option.Value<ReturnType<typeof sourceEvent>>;
  readonly fullName: string;
  readonly pullRequestKey: string;
  readonly memoryId: string;
}

const sourceKey = ({ event, fullName, pullRequestKey, memoryId }: SourceKeyOptions) => {
  if (event.kind === "import") return `import:${pullRequestKey}:${memoryId}`;
  if (event.kind === "description") return `description:${pullRequestKey}`;

  return `${event.kind}:${fullName}:${event.id}`;
};

export const githubSourceRow = ({
  memoryId,
  sourceKind,
  externalRef,
  eventId,
  quote,
  authorMemberId,
}: SourceProvenance) =>
  Option.all({
    ref: Option.fromNullable(externalRef),
    event: Option.flatMap(Option.fromNullable(eventId), sourceEvent),
  }).pipe(
    Option.filter(() => sourceKind === "connector"),
    Option.flatMap(({ ref, event }) =>
      Option.map(parseGithubPullRequestRef(ref), ({ repositoryFullName, number }) => {
        const pullRequestKey = `${repositoryFullName}#${number}`;

        return {
          key: sourceKey({ event, fullName: repositoryFullName, pullRequestKey, memoryId }),
          kind: event.kind,
          id: event.id,
          memoryId,
          fullName: repositoryFullName,
          number,
          externalRef: ref,
          pullRequestKey,
          memberAuthored:
            (event.kind === "review" || event.kind === "description") && authorMemberId !== null,
          quote,
        };
      }),
    ),
  );

export type GithubSourceRow = Option.Option.Value<ReturnType<typeof githubSourceRow>>;

export interface CandidateMemory {
  readonly id: string;
  readonly text: string;
  readonly createdAt: Date;
  readonly sources: ReadonlyArray<GithubSourceRow>;
}

const namesMachineAuthor = (text: string) => BOT_LOGIN.test(text) || MACHINE_AUTHOR_NAME.test(text);

export const sourceVerdict = (verdicts: GithubSourceVerdicts, source: GithubSourceRow) =>
  source.memberAuthored
    ? HUMAN_VERDICT
    : Option.getOrElse(Record.get(verdicts, source.key), () => UNKNOWN_VERDICT);

export const pullRequestAuthorVerdict = ({ user }: GithubPullRequestText) =>
  user?.type === GITHUB_BOT_TYPE
    ? ({ verdict: "machine", name: user.login } satisfies GithubSourceVerdict)
    : HUMAN_VERDICT;

interface MemoryPathOptions {
  readonly memory: CandidateMemory;
  readonly verdicts: GithubSourceVerdicts;
  readonly pullRequests: GithubPullRequestTexts;
}

export const memoryPath = ({ memory, verdicts, pullRequests }: MemoryPathOptions): MemoryPath => {
  const judged = Array.map(memory.sources, (source) => sourceVerdict(verdicts, source).verdict);

  if (Array.contains(judged, "human")) return "human";
  if (Array.contains(judged, "unknown")) return "unknown";
  if (!Array.contains(judged, "deleted")) return "machine";

  const quotes = Array.filterMap(memory.sources, ({ quote, pullRequestKey }) =>
    Option.map(Option.fromNullable(quote), (text) => ({ text, pullRequestKey })),
  );

  if (namesMachineAuthor(memory.text) || Array.some(quotes, ({ text }) => namesMachineAuthor(text)))
    return "machine_deleted_named";

  const redescribed =
    Array.isNonEmptyReadonlyArray(quotes) &&
    Array.every(quotes, ({ text, pullRequestKey }) =>
      Option.exists(
        Option.flatten(HashMap.get(pullRequests, pullRequestKey)),
        ({ title, body }) =>
          groundQuote({ quote: text, messageText: title }) ||
          groundQuote({ quote: text, messageText: body ?? "" }),
      ),
    );

  return redescribed ? "machine_deleted_redescribed" : "deleted_unknown";
};

interface AwaitsDescriptionOptions {
  readonly memory: CandidateMemory;
  readonly verdicts: GithubSourceVerdicts;
}

export const awaitsDescription = ({ memory, verdicts }: AwaitsDescriptionOptions) =>
  memoryPath({ memory, verdicts, pullRequests: HashMap.empty() }) === "deleted_unknown" &&
  Array.some(memory.sources, ({ quote }) => quote !== null);

export const retractedPath = (path: MemoryPath) => Array.contains(RETRACTED_PATHS, path);
