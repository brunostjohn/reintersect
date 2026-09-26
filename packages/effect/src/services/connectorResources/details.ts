import type {
  ConnectorResourceDetails,
  ConnectorResourceGithubDetails,
  ConnectorResourceLinearDetails,
} from "#schema/connectorResources";
import { Match, Option } from "effect";
import { connectorResourceDetailsOf } from "#schema/connectorResourceProjection";

const carriedGithubIdentifiers = (
  stored: ConnectorResourceGithubDetails,
  next: ConnectorResourceGithubDetails,
): ConnectorResourceGithubDetails =>
  next.repositoryId === undefined && stored.repositoryId !== undefined
    ? { ...next, repositoryId: stored.repositoryId }
    : next;

const carriedLinearIdentifiers = (
  stored: ConnectorResourceLinearDetails,
  next: ConnectorResourceLinearDetails,
): ConnectorResourceLinearDetails =>
  stored.kind === "issue" && next.kind === "issue"
    ? {
        ...next,
        ...(next.issueId === undefined && stored.issueId !== undefined
          ? { issueId: stored.issueId }
          : {}),
        ...(next.teamId === undefined && stored.teamId !== undefined
          ? { teamId: stored.teamId }
          : {}),
        ...(next.teamKey === undefined && stored.teamKey !== undefined
          ? { teamKey: stored.teamKey }
          : {}),
      }
    : next;

const carried = (
  stored: ConnectorResourceDetails,
  next: ConnectorResourceDetails,
): ConnectorResourceDetails =>
  Match.value(next).pipe(
    Match.tag("github", (github) =>
      stored._tag === "github" ? carriedGithubIdentifiers(stored, github) : github,
    ),
    Match.tag("linear", (linear) =>
      stored._tag === "linear" ? carriedLinearIdentifiers(stored, linear) : linear,
    ),
    Match.tag("granola", (granola) => granola),
    Match.tag("web", (web) => web),
    Match.tag("reintersect", (reintersect) => reintersect),
    Match.exhaustive,
  );

export const withCarriedIdentifiers = (
  stored: unknown,
  next: ConnectorResourceDetails,
): ConnectorResourceDetails =>
  Option.match(connectorResourceDetailsOf(stored), {
    onNone: () => next,
    onSome: (details) => carried(details, next),
  });

export interface ConnectorResourceAuthors {
  readonly authorLogin: string | null;
  readonly authorName: string | null;
  readonly authorAvatarUrl: string | null;
}

export const withCarriedAuthors = (
  stored: Partial<ConnectorResourceAuthors> | null | undefined,
  next: ConnectorResourceAuthors,
): ConnectorResourceAuthors => ({
  authorLogin: next.authorLogin ?? stored?.authorLogin ?? null,
  authorName: next.authorName ?? stored?.authorName ?? null,
  authorAvatarUrl: next.authorAvatarUrl ?? stored?.authorAvatarUrl ?? null,
});
