import type {
  MemoryCircleSource,
  MemoryExtractionSource,
  MemoryMessageIdentity,
  MemoryNewMessageSource,
  MemoryPersonSource,
  MemoryRepositorySource,
  MemoryScope,
} from "@reintersect/agent-memory";
import type { ConnectorAuthor, ConnectorMemoryEvent } from "@reintersect/effect/schema";
import type { MemoryConversationOwner } from "#memory/types";
import { AgentMemory, scopeKey, scrubSecretShapes } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  neutralizeSystemMetadataSentinel,
  profileName,
  redactSecrets,
} from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Match, Option, pipe } from "effect";
import { withCircleBookmarks } from "#memory/circleBookmarkSource";
import {
  connectorAuthorKey,
  connectorAuthorMembers,
  connectorAuthorName,
} from "#memory/connectorAuthors";
import { existingMemorySources, memoryDedupFacts } from "#memory/existingMemories";
import { buildMemoryMemberDirectory } from "#memory/memberDirectory";
import { observedOnFor, timeZoneLookup } from "#memory/observedOn";
import { profileFor, UNNAMED_MEMBER, UNNAMED_WORKSPACE } from "#memory/scopes";
import { capMemoryWindow, MEMORY_WINDOW_MAX_CHARS } from "#memory/watermark";
import { loadTeamBookmarks } from "#services/circleBookmarks";

export type ConnectorMemoryTarget =
  | { readonly kind: "circle"; readonly teamId: string; readonly name: string }
  | {
      readonly kind: "repository";
      readonly repositoryId: string;
      readonly repositoryFullName: string;
    }
  | { readonly kind: "workspace" };

interface ConnectorEntry {
  readonly author: ConnectorAuthor;
  readonly authorMemberId: string | null;
  readonly context: boolean;
  readonly observedOn: string;
  readonly text: string;
}

const COMMENT_EVENT_ACTIONS = ["commented", "review_submitted"];
const PULL_REQUEST_EDITED_ACTION = "updated";
const PULL_REQUEST_MERGED_ACTION = "merged";
const PULL_REQUEST_DESCRIPTION_ACTIONS = [
  "opened",
  PULL_REQUEST_EDITED_ACTION,
  PULL_REQUEST_MERGED_ACTION,
];

const githubAction = (event: ConnectorMemoryEvent, action: string) =>
  event.provider === "github" && event.action === action;

const connectorTextInComments = (event: ConnectorMemoryEvent) =>
  Array.contains(COMMENT_EVENT_ACTIONS, event.action) ||
  githubAction(event, PULL_REQUEST_EDITED_ACTION);

const connectorDescriptionBackground = (event: ConnectorMemoryEvent) =>
  connectorTextInComments(event) ||
  githubAction(event, PULL_REQUEST_MERGED_ACTION) ||
  event.bot === true;

export const connectorAppDescriptionEvent = (event: ConnectorMemoryEvent) =>
  event.bot === true &&
  event.provider === "github" &&
  Array.contains(PULL_REQUEST_DESCRIPTION_ACTIONS, event.action);

export const connectorEventMachineWritten = (event: ConnectorMemoryEvent) =>
  connectorAppDescriptionEvent(event) ||
  (connectorTextInComments(event) &&
    Array.isNonEmptyReadonlyArray(event.comments) &&
    Array.every(event.comments, ({ bot }) => bot === true));

export const pullRequestEditAddedNoText = (event: ConnectorMemoryEvent) =>
  githubAction(event, PULL_REQUEST_EDITED_ACTION) && Array.isEmptyReadonlyArray(event.comments);

const safeText = (text: string) =>
  neutralizeSystemMetadataSentinel(scrubSecretShapes(redactSecrets(text, []))).trim();

const attributedText = (author: ConnectorAuthor, memberId: string | null, text: string) =>
  memberId === null ? `Author: ${connectorAuthorName(author)}\n\n${text}` : text;

const mergeText = (event: ConnectorMemoryEvent) => {
  const merged = Option.match(Option.fromNullable(event.github?.number), {
    onNone: () => `This pull request (${event.title}) was merged`,
    onSome: (number) => `Pull request #${number} (${event.title}) was merged`,
  });

  return Option.match(Option.fromNullable(event.github?.baseRef), {
    onNone: () => `${merged}.`,
    onSome: (baseRef) => `${merged} into ${baseRef}.`,
  });
};

export const connectorTargetScope = (target: ConnectorMemoryTarget, organizationId: string) =>
  Match.value(target).pipe(
    Match.discriminatorsExhaustive("kind")({
      circle: ({ teamId }): MemoryScope => ({ kind: "circle", organizationId, teamId }),
      repository: ({ repositoryFullName, repositoryId }): MemoryScope => ({
        kind: "repository",
        organizationId,
        repositoryId,
        repositoryFullName,
      }),
      workspace: (): MemoryScope => ({ kind: "workspace", organizationId }),
    }),
  );

export interface ConnectorMemorySourceOptions {
  readonly connectorResourceId: string;
  readonly currentDate: string;
  readonly event: ConnectorMemoryEvent;
  readonly organizationId: string;
  readonly target: ConnectorMemoryTarget;
}

export const buildConnectorMemorySource = Effect.fn("memory.connectorSource")(function* ({
  connectorResourceId,
  currentDate,
  event,
  organizationId,
  target,
}: ConnectorMemorySourceOptions) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;

  const authors = [event.author, ...event.comments.map(({ author }) => author)];
  const memberIdByKey = yield* connectorAuthorMembers({
    authors,
    organizationId,
    provider: event.provider,
  });
  const memberIdOf = (author: ConnectorAuthor) =>
    Option.getOrNull(
      Option.flatMap(connectorAuthorKey(event.provider, author), (key) =>
        HashMap.get(memberIdByKey, key),
      ),
    );
  const memberIds = pipe(
    authors,
    Array.filterMap((author) => Option.fromNullable(memberIdOf(author))),
    Array.dedupe,
  );
  const memberRows = yield* db.member.findMany({
    where: { id: { in: memberIds }, organizationId, deactivated: false },
    select: {
      id: true,
      timeZone: true,
      userId: true,
      user: { select: { firstName: true, lastName: true } },
    },
  });
  const memberById = HashMap.fromIterable(memberRows.map((row) => [row.id, row] as const));
  const activeMembers = pipe(
    memberIds,
    Array.filterMap((memberId) => HashMap.get(memberById, memberId)),
  );
  const handled = Array.map(activeMembers, (member, index) => ({
    handle: `m${index + 1}`,
    member,
  }));
  const directory = yield* buildMemoryMemberDirectory({
    excludedMemberIds: Array.map(activeMembers, ({ id }) => id),
    handleOffset: activeMembers.length,
    organizationId,
  });
  const handleByMemberId = HashMap.fromIterable(
    Array.map(handled, ({ handle, member }) => [member.id, handle] as const),
  );
  const timeZoneFor = timeZoneLookup(
    HashMap.fromIterable(
      Array.filterMap(memberRows, ({ id, timeZone }) =>
        Option.map(Option.fromNullable(timeZone), (zone) => [id, zone] as const),
      ),
    ),
    undefined,
  );
  const eventAuthorMemberId = memberIdOf(event.author);
  const headline = safeText(`${event.title}\n\n${event.body}`);
  const headEntry = pipe(
    headline,
    Option.liftPredicate((value) => value.length > 0),
    Option.map(
      (value): ConnectorEntry => ({
        author: event.author,
        authorMemberId: eventAuthorMemberId,
        context: connectorDescriptionBackground(event),
        observedOn: event.createdAt,
        text: attributedText(event.author, eventAuthorMemberId, value),
      }),
    ),
  );
  const mergeEntry = pipe(
    Option.liftPredicate(event, (value) => githubAction(value, PULL_REQUEST_MERGED_ACTION)),
    Option.map(
      (merged): ConnectorEntry => ({
        author: merged.author,
        authorMemberId: eventAuthorMemberId,
        context: false,
        observedOn: merged.updatedAt,
        text: attributedText(merged.author, eventAuthorMemberId, safeText(mergeText(merged))),
      }),
    ),
  );
  const humanComments = Array.filter(event.comments, (comment) => comment.bot !== true);
  const commentEntries = Array.filterMap(humanComments, (comment) =>
    pipe(
      safeText(comment.body),
      Option.liftPredicate((value) => value.length > 0),
      Option.map((value): ConnectorEntry => {
        const authorMemberId = memberIdOf(comment.author);

        return {
          author: comment.author,
          authorMemberId,
          context: false,
          observedOn: comment.createdAt,
          text: attributedText(comment.author, authorMemberId, value),
        };
      }),
    ),
  );
  const window = capMemoryWindow({
    budgetChars: MEMORY_WINDOW_MAX_CHARS,
    entries: [...Array.getSomes([headEntry, mergeEntry]), ...commentEntries],
  });
  const entries = window.entries.map((entry) => ({
    ...entry,
    observedOn: observedOnFor(new Date(entry.observedOn), timeZoneFor(entry.authorMemberId)),
  }));
  const scope = connectorTargetScope(target, organizationId);
  const readScopes: ReadonlyArray<MemoryScope> =
    target.kind === "workspace" ? [scope] : [scope, { kind: "workspace", organizationId }];

  const scopeProfiles = yield* agentMemory.profile.get({ scopes: readScopes });
  const profiles = HashMap.fromIterable(
    scopeProfiles.map((profile) => [scopeKey(profile.scope), profile.summary] as const),
  );
  const organization = yield* db.organization.findUnique({
    where: { id: organizationId },
    select: { name: true },
  });
  const groups = yield* agentMemory.findDedupCandidates({
    facts: memoryDedupFacts(
      entries.map(({ context, text }) => ({ context, role: "person" as const, text })),
      readScopes,
    ),
    organizationId,
  });
  const { existingMemories, memoryIds } = existingMemorySources(groups, {
    circleHandles: target.kind === "circle" ? HashMap.make([target.teamId, "c1"]) : HashMap.empty(),
    memberHandles: HashMap.empty(),
    repositoryHandles:
      target.kind === "repository" ? HashMap.make([target.repositoryId, "r1"]) : HashMap.empty(),
  });
  const bookmarks = yield* loadTeamBookmarks(target.kind === "circle" ? [target.teamId] : []);
  const circles: ReadonlyArray<MemoryCircleSource> =
    target.kind === "circle"
      ? [
          withCircleBookmarks(
            {
              handle: "c1",
              name: target.name,
              isPrimary: true,
              profile: profileFor(profiles, scope),
            },
            bookmarks.get(target.teamId) ?? [],
          ),
        ]
      : [];
  const repositories: ReadonlyArray<MemoryRepositorySource> =
    target.kind === "repository"
      ? [
          {
            handle: "r1",
            label: target.repositoryFullName,
            defaultBranch: null,
            origin: "named",
            profile: profileFor(profiles, scope),
          },
        ]
      : [];
  const handleOf = (memberId: string | null) =>
    Option.getOrNull(
      Option.flatMap(Option.fromNullable(memberId), (id) => HashMap.get(handleByMemberId, id)),
    );
  const source: MemoryExtractionSource = {
    mode: { personalExtraction: false, sourceKind: "connector" },
    currentDate,
    workspace: {
      name: organization?.name || UNNAMED_WORKSPACE,
      profile: profileFor(profiles, { kind: "workspace", organizationId }),
    },
    people: Array.map(
      handled,
      ({ handle, member }): MemoryPersonSource => ({
        handle,
        name: profileName(member.user) || UNNAMED_MEMBER,
        isOwner: false,
      }),
    ),
    peopleProfiles: [],
    members: directory.members,
    circles,
    repositories,
    existingMemories,
    priorMessages: [],
    newMessages: entries.map(
      (entry, index): MemoryNewMessageSource => ({
        handle: `s${index + 1}`,
        from: handleOf(entry.authorMemberId),
        role: "person",
        observedOn: entry.observedOn,
        context: entry.context,
        evidenceFor: null,
        repositoryHandle: null,
        text: entry.text,
        servingRequestOf: null,
      }),
    ),
    identities: {
      organizationId,
      members: [
        ...Array.map(handled, ({ handle, member }) => ({
          handle,
          memberId: member.id,
        })),
        ...directory.memberIdentities,
      ],
      circleIds: target.kind === "circle" ? [{ handle: "c1", teamId: target.teamId }] : [],
      repositoryIds:
        target.kind === "repository" ? [{ handle: "r1", repositoryId: target.repositoryId }] : [],
      memoryIds,
      messageIds: entries.map(
        (entry, index): MemoryMessageIdentity => ({
          handle: `s${index + 1}`,
          kind: "connector",
          authorMemberId: entry.authorMemberId,
          externalRef: event.externalRef,
          eventId: event.eventId,
          externalUrl: event.url,
          connectorResourceId,
        }),
      ),
    },
  };

  return {
    owner: Option.map(
      Array.head(activeMembers),
      (member): MemoryConversationOwner => ({
        memberId: member.id,
        orgId: organizationId,
        userId: member.userId,
      }),
    ),
    scopes: readScopes,
    source,
    truncated: window.truncated,
    windowChars: window.chars,
  };
});
