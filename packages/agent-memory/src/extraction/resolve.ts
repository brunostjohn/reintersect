import type { MemoryProvenanceInput } from "#schema/provenance";
import type { MemoryScope } from "#schema/scope";
import type {
  MemoryExtractionIdentities,
  MemoryExtractionSource,
  MemoryMessageIdentity,
  MemoryNewMessageSource,
} from "#source/types";
import type {
  MemoryValidationCode,
  MemoryValidationIssue,
  MemoryValidationPath,
} from "./invariants";
import type { MemoryScopeWire, MemorySourceWire } from "./schemas";
import type { MemoryExtractionHandleRegistry } from "./types";
import { Array, Match, Option, pipe } from "effect";
import { groundSource } from "./grounding";
import { scopeHandleKey } from "./handles";
import {
  memoryValidationIssue,
  pageOnlySupportIssues,
  supersedesSubjectRoleFact,
} from "./invariants";
import { linkedRecordSupport } from "./linkedRecords";
import { provenanceSourceFor } from "./provenance";
import { containsSecretShape } from "./secrets";

export interface MemoryResolutionContext {
  readonly source: MemoryExtractionSource;
  readonly registry: MemoryExtractionHandleRegistry;
  readonly organizationId: string;
  readonly memberIds: ReadonlyMap<string, string>;
  readonly teamIds: ReadonlyMap<string, string>;
  readonly repositoryIds: ReadonlyMap<string, string>;
  readonly memoryIds: ReadonlyMap<string, string>;
  readonly messages: ReadonlyMap<string, MemoryMessageIdentity>;
  readonly ownerHandles: ReadonlySet<string>;
  readonly sourceMemberHandles: ReadonlySet<string>;
}

export interface CreateMemoryResolutionContextOptions {
  readonly source: MemoryExtractionSource;
  readonly registry: MemoryExtractionHandleRegistry;
  readonly identities: MemoryExtractionIdentities;
}

const handleMap = <A extends { readonly handle: string }>(
  entries: ReadonlyArray<A>,
  read: (entry: A) => string,
) => new Map(Array.map(entries, (entry) => [entry.handle, read(entry)] as const));

export const createMemoryResolutionContext = ({
  source,
  registry,
  identities,
}: CreateMemoryResolutionContextOptions): MemoryResolutionContext => ({
  source,
  registry,
  organizationId: identities.organizationId,
  memberIds: handleMap(identities.members, (entry) => entry.memberId),
  teamIds: handleMap(identities.circleIds, (entry) => entry.teamId),
  repositoryIds: handleMap(identities.repositoryIds, (entry) => entry.repositoryId),
  memoryIds: handleMap(identities.memoryIds, (entry) => entry.memoryId),
  messages: new Map(Array.map(identities.messageIds, (entry) => [entry.handle, entry] as const)),
  ownerHandles: new Set(
    Array.filterMap(source.people, (person) =>
      person.isOwner ? Option.some(person.handle) : Option.none(),
    ),
  ),
  sourceMemberHandles: new Set(Array.map(source.people, (person) => person.handle)),
});

export interface MemoryChecked<A> {
  readonly value: A;
  readonly issues: ReadonlyArray<MemoryValidationIssue>;
}

export interface ResolvedMemoryScope {
  readonly scope: MemoryScope;
  readonly memberHandle: string | null;
  readonly repositoryHandle: string | null;
}

interface UnresolvedOptions {
  readonly code: MemoryValidationCode;
  readonly path: MemoryValidationPath;
  readonly message: string;
}

const unresolved = ({ code, path, message }: UnresolvedOptions): MemoryChecked<null> => ({
  value: null,
  issues: [memoryValidationIssue({ code, path, message })],
});

const resolvedScope = (
  scope: MemoryScope,
  handles: Omit<ResolvedMemoryScope, "scope">,
): MemoryChecked<ResolvedMemoryScope> => ({ value: { scope, ...handles }, issues: [] });

export interface ResolveMemoryScopeOptions {
  readonly context: MemoryResolutionContext;
  readonly wireScope: MemoryScopeWire;
  readonly path: MemoryValidationPath;
}

export const resolveMemoryScope = ({
  context,
  wireScope,
  path,
}: ResolveMemoryScopeOptions): MemoryChecked<ResolvedMemoryScope | null> =>
  Match.value(wireScope).pipe(
    Match.discriminatorsExhaustive("kind")({
      member: ({ memberHandle }) =>
        pipe(
          Option.fromNullable(context.memberIds.get(memberHandle)),
          Option.filter(() => context.sourceMemberHandles.has(memberHandle)),
          Option.filter(() => Option.isSome(context.registry.resolve("member", memberHandle))),
          Option.match({
            onNone: () =>
              unresolved({
                code: "unknown_member_handle",
                path: [...path, "memberHandle"],
                message: `"${memberHandle}" is not a person who appears in this source`,
              }),
            onSome: (memberId) =>
              resolvedScope(
                { kind: "member", organizationId: context.organizationId, memberId },
                { memberHandle, repositoryHandle: null },
              ),
          }),
        ),
      circle: ({ circleHandle }) => {
        if (Array.isEmptyReadonlyArray(context.source.circles)) {
          return unresolved({
            code: "circle_not_allowed",
            path: [...path, "circleHandle"],
            message: "This source may not write circle memories",
          });
        }

        return pipe(
          Option.fromNullable(context.teamIds.get(circleHandle)),
          Option.filter(() => Option.isSome(context.registry.resolve("circle", circleHandle))),
          Option.match({
            onNone: () =>
              unresolved({
                code: "unknown_circle_handle",
                path: [...path, "circleHandle"],
                message: `"${circleHandle}" is not a circle this source may write into`,
              }),
            onSome: (teamId) =>
              resolvedScope(
                { kind: "circle", organizationId: context.organizationId, teamId },
                { memberHandle: null, repositoryHandle: null },
              ),
          }),
        );
      },
      repository: ({ repositoryHandle }) => {
        if (Array.isEmptyReadonlyArray(context.source.repositories)) {
          return unresolved({
            code: "repository_not_allowed",
            path: [...path, "repositoryHandle"],
            message: "This source may not write repository memories",
          });
        }

        return pipe(
          Option.all({
            repositoryId: Option.fromNullable(context.repositoryIds.get(repositoryHandle)),
            resolution: context.registry.resolve("repository", repositoryHandle),
          }),
          Option.match({
            onNone: () =>
              unresolved({
                code: "unknown_repository_handle",
                path: [...path, "repositoryHandle"],
                message: `"${repositoryHandle}" is not a repository this source may write into`,
              }),
            onSome: ({ repositoryId, resolution }) =>
              resolvedScope(
                {
                  kind: "repository",
                  organizationId: context.organizationId,
                  repositoryId,
                  repositoryFullName:
                    resolution.kind === "repository" ? resolution.repository.label : null,
                },
                { memberHandle: null, repositoryHandle },
              ),
          }),
        );
      },
      workspace: () =>
        resolvedScope(
          { kind: "workspace", organizationId: context.organizationId },
          { memberHandle: null, repositoryHandle: null },
        ),
    }),
  );

export interface ResolveAboutMemberOptions {
  readonly context: MemoryResolutionContext;
  readonly handle: string | null;
  readonly path: MemoryValidationPath;
}

export const resolveAboutMember = ({
  context,
  handle,
  path,
}: ResolveAboutMemberOptions): MemoryChecked<string | null> => {
  if (handle === null) return { value: null, issues: [] };

  return pipe(
    Option.fromNullable(context.memberIds.get(handle)),
    Option.filter(() => Option.isSome(context.registry.resolve("member", handle))),
    Option.match({
      onNone: () =>
        unresolved({
          code: "unknown_about_member_handle",
          path: [...path, "aboutMember"],
          message: `"${handle}" is neither a person in this source nor a member of this workspace, so the memory is recorded without a subject`,
        }),
      onSome: (memberId): MemoryChecked<string> => ({ value: memberId, issues: [] }),
    }),
  );
};

export interface ResolvedMemoryEvidence {
  readonly messages: ReadonlyArray<MemoryNewMessageSource>;
  readonly provenance: ReadonlyArray<MemoryProvenanceInput>;
}

interface ResolvedMemorySource extends ReturnType<typeof linkedRecordSupport> {
  readonly message: MemoryNewMessageSource;
}

export interface ResolveMemoryEvidenceOptions {
  readonly context: MemoryResolutionContext;
  readonly sources: ReadonlyArray<MemorySourceWire>;
  readonly path: MemoryValidationPath;
}

const resolveMemorySource = ({
  context,
  sources,
  path,
}: ResolveMemoryEvidenceOptions): ReadonlyArray<MemoryChecked<ResolvedMemorySource | null>> =>
  Array.map(sources, (wireSource, index) => {
    const sourcePath = [...path, "sources", index];
    const resolution = context.registry.resolve("message", wireSource.messageHandle);
    const identity = context.messages.get(wireSource.messageHandle);

    if (
      Option.isNone(resolution) ||
      resolution.value.kind !== "message" ||
      identity === undefined
    ) {
      return unresolved({
        code: "unknown_message_handle",
        path: [...sourcePath, "messageHandle"],
        message: `"${wireSource.messageHandle}" is not one of the new messages`,
      });
    }

    const { message } = resolution.value;
    const grounded = groundSource({ message, quote: wireSource.quote });

    if (grounded.outcome === "context_message") return { value: null, issues: [] };

    const secretQuote = grounded.quote !== null && containsSecretShape(grounded.quote);
    const provenance: MemoryProvenanceInput = {
      source: provenanceSourceFor({ identity, role: message.role }),
      authorMemberId: identity.authorMemberId,
      observedAt: new Date(message.observedOn),
      quote: secretQuote ? null : grounded.quote,
    };

    return {
      value: {
        message,
        ...linkedRecordSupport({ identity, message, provenance, quote: grounded.quote }),
      },
      issues: [
        ...(grounded.outcome === "quote_not_verbatim"
          ? [
              memoryValidationIssue({
                code: "quote_not_verbatim",
                path: [...sourcePath, "quote"],
                message: "The quote does not appear in the message it cites",
              }),
            ]
          : []),
        ...(secretQuote
          ? [
              memoryValidationIssue({
                code: "quote_contains_secret",
                path: [...sourcePath, "quote"],
                message: "A quote never carries a credential, key, or environment value",
              }),
            ]
          : []),
      ],
    };
  });

export const resolveMemoryEvidence = (
  options: ResolveMemoryEvidenceOptions,
): MemoryChecked<ResolvedMemoryEvidence> => {
  const resolved = resolveMemorySource(options);
  const kept = Array.filterMap(resolved, (entry) => Option.fromNullable(entry.value));

  return {
    value: {
      messages: Array.map(kept, (entry) => entry.message),
      provenance: Array.flatMap(kept, (entry) => entry.provenance),
    },
    issues: [
      ...Array.flatMap(resolved, (entry) => entry.issues),
      ...pageOnlySupportIssues({
        path: options.path,
        supports: Array.map(kept, (entry) => entry.support),
      }),
    ],
  };
};

export interface ResolveSupersedeTargetOptions {
  readonly context: MemoryResolutionContext;
  readonly handle: string;
  readonly wireScope: MemoryScopeWire;
  readonly aboutMemberHandle: string | null;
  readonly path: MemoryValidationPath;
  readonly alreadyClaimed: boolean;
}

export const resolveSupersedeTarget = ({
  context,
  handle,
  wireScope,
  aboutMemberHandle,
  path,
  alreadyClaimed,
}: ResolveSupersedeTargetOptions): MemoryChecked<string | null> => {
  const targetPath = [...path, "supersedes"];
  const resolution = context.registry.resolve("memory", handle);
  const memoryId = context.memoryIds.get(handle);

  if (Option.isNone(resolution) || resolution.value.kind !== "memory" || memoryId === undefined) {
    return unresolved({
      code: "unknown_memory_handle",
      path: targetPath,
      message: `"${handle}" is not one of the existing memories`,
    });
  }
  if (alreadyClaimed) {
    return unresolved({
      code: "supersede_duplicate_target",
      path: targetPath,
      message: "An existing memory is replaced by exactly one new memory",
    });
  }
  if (resolution.value.memory.status !== "current") {
    return unresolved({
      code: "supersede_target_retired",
      path: targetPath,
      message: "Only a current memory can be superseded",
    });
  }
  const targetScope = resolution.value.memory.scope;
  const replacesRoleFact = supersedesSubjectRoleFact({
    scopeKind: wireScope.kind,
    subject: aboutMemberHandle,
    targetKind: resolution.value.memory.kind,
    targetMember: targetScope.kind === "member" ? targetScope.memberHandle : null,
  });

  if (!replacesRoleFact && scopeHandleKey(targetScope) !== scopeHandleKey(wireScope)) {
    return unresolved({
      code: "supersede_scope_mismatch",
      path: targetPath,
      message:
        "A superseding memory keeps the scope of the memory it replaces, unless a circle or workspace memory replaces its own subject's role fact",
    });
  }
  if (wireScope.kind === "member" && !context.ownerHandles.has(wireScope.memberHandle)) {
    return unresolved({
      code: "member_supersede_not_allowed",
      path: targetPath,
      message: "Only the owner's own memories can be replaced from this source",
    });
  }

  return { value: memoryId, issues: [] };
};
