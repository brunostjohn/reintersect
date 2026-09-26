import type {
  MemoryCircleSource,
  MemoryPersonProfileSource,
  MemoryPersonSource,
  MemoryRepositorySource,
  MemoryScope,
  MemoryWorkspaceSource,
} from "@reintersect/agent-memory";
import type { MemoryRepositoryCandidate } from "#memory/repositoryScopes";
import type { MemoryConversationOwner } from "#memory/types";
import { AgentMemory, scopeKey } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { profileName } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { withCircleBookmarks } from "#memory/circleBookmarkSource";
import { buildMemoryMemberDirectory } from "#memory/memberDirectory";
import { loadTeamBookmarks } from "#services/circleBookmarks";

export const UNNAMED_MEMBER = "Teammate";
export const UNNAMED_WORKSPACE = "Workspace";

export interface MemoryScopeInputsOptions {
  readonly allowed: ReadonlyArray<MemoryScope>;
  readonly authorMemberIds: ReadonlyArray<string>;
  readonly owner: MemoryConversationOwner;
  readonly personalExtraction: boolean;
  readonly primaryCircleIds: ReadonlyArray<string>;
  readonly repositoryCandidates: ReadonlyArray<MemoryRepositoryCandidate>;
}

const handles = (prefix: string, count: number) =>
  Array.makeBy(count, (index) => `${prefix}${index + 1}`);

export const profileFor = (profiles: HashMap.HashMap<string, string>, scope: MemoryScope) =>
  pipe(
    HashMap.get(profiles, scopeKey(scope)),
    Option.filter((summary) => summary.trim().length > 0),
    Option.getOrElse(() => null),
  );

export const buildMemoryScopeInputs = Effect.fn("memory.scopes.build")(function* ({
  allowed,
  authorMemberIds,
  owner,
  personalExtraction,
  primaryCircleIds,
  repositoryCandidates,
}: MemoryScopeInputsOptions) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;

  const requestedMemberIds = personalExtraction
    ? [owner.memberId]
    : Array.dedupe([owner.memberId, ...authorMemberIds]);
  const memberRows = yield* db.member.findMany({
    where: { id: { in: requestedMemberIds }, organizationId: owner.orgId, deactivated: false },
    select: { id: true, user: { select: { firstName: true, lastName: true } } },
  });
  const memberById = HashMap.fromIterable(memberRows.map((row) => [row.id, row] as const));
  const activeMembers = pipe(
    requestedMemberIds,
    Array.filterMap((memberId) => HashMap.get(memberById, memberId)),
  );
  const circleIds = pipe(
    allowed,
    Array.filterMap((scope) =>
      scope.kind === "circle" ? Option.some(scope.teamId) : Option.none(),
    ),
  );
  const teamRows = yield* db.team.findMany({
    where: { id: { in: [...circleIds] } },
    select: { id: true, name: true },
  });
  const bookmarksByTeamId = yield* loadTeamBookmarks(Array.map(teamRows, ({ id }) => id));
  const organization = yield* db.organization
    .findUnique({ where: { id: owner.orgId }, select: { name: true } })
    .pipe(Effect.map(Option.fromNullable));
  const allowedRepositoryIds = HashSet.fromIterable(
    pipe(
      allowed,
      Array.filterMap((scope) =>
        scope.kind === "repository" ? Option.some(scope.repositoryId) : Option.none(),
      ),
    ),
  );
  const allowedRepositories = pipe(
    repositoryCandidates,
    Array.filter(({ repositoryId }) => HashSet.has(allowedRepositoryIds, repositoryId)),
  );

  const memberHandles = handles("m", activeMembers.length);
  const directory = yield* buildMemoryMemberDirectory({
    excludedMemberIds: Array.map(activeMembers, ({ id }) => id),
    handleOffset: activeMembers.length,
    organizationId: owner.orgId,
  });
  const circleHandles = handles("c", teamRows.length);
  const repositoryHandles = handles("r", allowedRepositories.length);
  const memberScopes = activeMembers.map(
    ({ id }): MemoryScope => ({ kind: "member", organizationId: owner.orgId, memberId: id }),
  );
  const repositoryScopes = allowedRepositories.map(
    ({ label, repositoryId }): MemoryScope => ({
      kind: "repository",
      organizationId: owner.orgId,
      repositoryId,
      repositoryFullName: label,
    }),
  );
  const scopes = Array.dedupeWith(
    [...allowed, ...memberScopes, ...repositoryScopes],
    (left, right) => scopeKey(left) === scopeKey(right),
  );
  const readScopes = personalExtraction
    ? scopes
    : Array.filter(scopes, (scope) => scope.kind !== "member");
  const scopeProfiles = yield* agentMemory.profile.get({ scopes: readScopes });
  const profiles = HashMap.fromIterable(
    scopeProfiles.map((profile) => [scopeKey(profile.scope), profile.summary] as const),
  );
  const primary = HashSet.fromIterable(primaryCircleIds);

  const people = Array.zipWith(
    memberHandles,
    activeMembers,
    (handle, member): MemoryPersonSource => ({
      handle,
      name: profileName(member.user) || UNNAMED_MEMBER,
      isOwner: member.id === owner.memberId,
    }),
  );
  const peopleProfiles = pipe(
    Array.zipWith(memberHandles, memberScopes, (handle, scope) => ({
      handle,
      profile: profileFor(profiles, scope),
    })),
    Array.filterMap(({ handle, profile }) =>
      profile === null
        ? Option.none()
        : Option.some({ handle, profile } as MemoryPersonProfileSource),
    ),
  );
  const circles = Array.zipWith(circleHandles, teamRows, (handle, team): MemoryCircleSource => {
    const circle: MemoryCircleSource = {
      handle,
      name: team.name,
      isPrimary: HashSet.has(primary, team.id),
      profile: profileFor(profiles, {
        kind: "circle",
        organizationId: owner.orgId,
        teamId: team.id,
      }),
    };

    return withCircleBookmarks(circle, bookmarksByTeamId.get(team.id) ?? []);
  });
  const repositories = Array.zipWith(
    repositoryHandles,
    allowedRepositories,
    (handle, repository): MemoryRepositorySource => ({
      handle,
      label: repository.label,
      defaultBranch: repository.defaultBranch,
      origin: repository.origin,
      profile: profileFor(profiles, {
        kind: "repository",
        organizationId: owner.orgId,
        repositoryId: repository.repositoryId,
        repositoryFullName: repository.label,
      }),
    }),
  );
  const workspace: MemoryWorkspaceSource = {
    name: Option.match(organization, {
      onNone: () => UNNAMED_WORKSPACE,
      onSome: ({ name }) => name || UNNAMED_WORKSPACE,
    }),
    profile: profileFor(profiles, { kind: "workspace", organizationId: owner.orgId }),
  };

  return {
    circles,
    circleIdentities: Array.zipWith(circleHandles, teamRows, (handle, team) => ({
      handle,
      teamId: team.id,
    })),
    directoryIdentities: directory.memberIdentities,
    handleByMemberId: HashMap.fromIterable(
      Array.zipWith(memberHandles, activeMembers, (handle, member) => [member.id, handle] as const),
    ),
    handleByRepositoryId: HashMap.fromIterable(
      Array.zipWith(
        repositoryHandles,
        allowedRepositories,
        (handle, repository) => [repository.repositoryId, handle] as const,
      ),
    ),
    memberIdentities: Array.zipWith(memberHandles, activeMembers, (handle, member) => ({
      handle,
      memberId: member.id,
    })),
    members: directory.members,
    people,
    peopleProfiles,
    readScopes,
    repositories,
    repositoryIdentities: Array.zipWith(
      repositoryHandles,
      allowedRepositories,
      (handle, repository) => ({ handle, repositoryId: repository.repositoryId }),
    ),
    scopes,
    workspace,
  };
});

export type MemoryScopeInputs = Effect.Effect.Success<ReturnType<typeof buildMemoryScopeInputs>>;
