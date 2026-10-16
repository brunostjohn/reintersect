import type { LinearReferenceTarget } from "#schema/externalReferences/linear";
import type { LinearIssueFields } from "./response";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Equal, Exit, Fiber, Layer, Option, Schema, TestClock } from "effect";
import { LinearIssueSearchQuery } from "#schema/externalReferences/index";
import { LinearAccountWorkspaceMismatch } from "#schema/externalReferences/linear";
import { sealIntegrationSecrets } from "#services/integrations/secrets";
import { WorkspaceIntegrations } from "#services/workspaceIntegrations/context";
import { AppSecretsEncryptionTestLayer } from "#testFixtures/appSecretsEncryption";
import { LinearIssues } from "./index";

interface WorkspaceIntegrationRead {
  readonly where: { readonly organizationId_provider: { readonly organizationId: string } };
}

const ISSUE = {
  identifier: "REI-123",
  previousIdentifiers: [],
  url: "https://linear.app/reintersect/issue/REI-123/demo",
  title: "Demo issue",
  description: "Description",
  priorityLabel: "High",
  priority: 2 as const,
  updatedAt: "2026-09-10T12:00:00.000Z",
  archivedAt: null,
  trashed: false,
  state: { id: "state1", name: "In Progress", type: "started", color: "#abcdef" },
  assignee: { id: "linked_linear_user", name: "Alex" },
  project: null,
  team: {
    name: "Reintersect",
  },
};

const RICH_ISSUE = {
  ...ISSUE,
  creator: { id: "user_2", name: "Bruno St John", avatarUrl: "https://linear.app/avatars/u2.png" },
  createdAt: "2026-09-01T08:00:00.000Z",
  estimate: 3,
  dueDate: "2026-10-01",
  parent: { identifier: "REI-100" },
  project: { id: "project_1", name: "Wave one", url: "https://linear.app/reintersect/project/p1" },
  cycle: {
    id: "cycle_1",
    name: "Cycle 12",
    number: 12,
    startsAt: "2026-09-01T00:00:00.000Z",
    endsAt: "2026-09-15T00:00:00.000Z",
  },
  labels: {
    nodes: [
      { id: "label_1", name: "bug", color: "#eb5757" },
      { id: "label_2", name: "chore", color: "not-a-color" },
      { id: "", name: "dropped", color: null },
    ],
  },
};

const PROJECT = {
  id: "project_1",
  name: "Wave one",
  url: "https://linear.app/reintersect/project/p1",
  description: "Ship the wave",
  progress: 0.42,
  startDate: "2026-09-01",
  targetDate: "2026-10-01",
  issueCountHistory: [3, 7, 11],
  status: { name: "In Progress" },
  lead: { id: "user_1", name: "Alex", avatarUrl: "https://linear.app/avatars/user_1.png" },
  teams: { nodes: [{ id: "team_1", key: "REI", name: "Reintersect" }] },
};

const CYCLE = {
  id: "cycle_1",
  name: "Cycle 12",
  number: 12,
  startsAt: "2026-09-01T00:00:00.000Z",
  endsAt: "2026-09-15T00:00:00.000Z",
  progress: 0.5,
  issueCountHistory: [4, 9],
  completedIssueCountHistory: [1, 5],
  team: { id: "team_1", key: "REI", name: "Reintersect" },
};

const MOVED_ISSUE = {
  ...ISSUE,
  identifier: "ENG-456",
  previousIdentifiers: ["OLD-89", "REI-123"],
  url: "https://linear.app/reintersect/issue/ENG-456/demo",
};

const MISSING_ISSUE_ERROR = {
  message: "private provider detail",
  path: ["issue"],
  extensions: { code: "ENTITY_NOT_FOUND" },
};

interface FixtureOptions {
  readonly cursor?: string;
  readonly personalConnection?: {
    accountExternalId: string | null;
    linearProviderSpecifics: {
      revokedAt: Date | null;
      expiresAt?: Date;
      accountId?: string | null;
      email?: string;
    } | null;
  } | null;
  readonly onPersonalRead?: (args: unknown) => void;
  readonly filter?: "all" | "assigned" | "active";
  readonly expiresAt?: Date;
  readonly refreshFailedAt?: Date;
  readonly stall?: boolean;
  readonly connected?: boolean;
  readonly organizationId?: string;
  readonly issue?: typeof LinearIssueFields.Type | null;
  readonly project?: unknown;
  readonly cycle?: unknown;
  readonly entityResponseBody?: unknown;
  readonly status?: number;
  readonly responseBody?: unknown;
  readonly assigneeResponseBody?: unknown;
  readonly assigneeVisible?: boolean;
  readonly assigneeStatus?: number;
  readonly onRead?: (args: unknown) => void;
  readonly onRefresh?: (orgId: string) => void;
  readonly onRequest?: (request: HttpClientRequest.HttpClientRequest) => void;
  readonly onAssigneeRequest?: (request: HttpClientRequest.HttpClientRequest) => void;
}

const fixture = (options: FixtureOptions = {}) => {
  const organization = { id: options.organizationId ?? "linear_org_1" };
  const assigneeBody = options.assigneeResponseBody ?? {
    data: {
      organization,
      users: {
        nodes: options.assigneeVisible === false ? [] : [{ id: "linked_linear_user" }],
      },
    },
  };
  const issueBody = options.responseBody ?? {
    data: {
      organization,
      issue: options.issue === undefined ? ISSUE : options.issue,
      issues: {
        nodes: options.issue === null ? [] : [options.issue ?? ISSUE],
        pageInfo: { hasNextPage: false, endCursor: null },
      },
    },
  };

  const cycleNode = options.cycle === undefined ? CYCLE : options.cycle;
  const entityBody =
    options.entityResponseBody ??
    ({
      data: {
        organization,
        project: options.project === undefined ? PROJECT : options.project,
        cycle: cycleNode,
        cycles: { nodes: cycleNode === null ? [] : [cycleNode] },
      },
    } as unknown);

  return Layer.mergeAll(
    AppSecretsEncryptionTestLayer,
    Layer.succeed(PrismaService, {
      integrationConnection: {
        findFirst: (args: unknown) => {
          options.onPersonalRead?.(args);

          return Effect.succeed(
            options.personalConnection === undefined
              ? {
                  accountExternalId: "linked_linear_user",
                  linearProviderSpecifics: {
                    revokedAt: null,
                    accountId: null,
                    email: "different@linear.example",
                    expiresAt: new Date(-1),
                  },
                }
              : options.personalConnection,
          );
        },
      },
      workspaceIntegration: {
        findUnique: (args: WorkspaceIntegrationRead) => {
          options.onRead?.(args);

          return sealIntegrationSecrets(
            {
              tier: "workspace",
              ownerId: args.where.organizationId_provider.organizationId,
              provider: "Linear",
            },
            {
              accessToken: "workspace-token",
              expiresAt: options.expiresAt ?? null,
              revokedAt: null,
            },
          ).pipe(
            Effect.map((linearProviderSpecifics) =>
              options.connected === false
                ? null
                : {
                    status: "Active",
                    accountExternalId: "linear_org_1",
                    refreshFailedAt: options.refreshFailedAt ?? null,
                    linearProviderSpecifics,
                  },
            ),
            Effect.provide(AppSecretsEncryptionTestLayer),
          );
        },
      },
    } as never),
    Layer.succeed(WorkspaceIntegrations, {
      begin: () => Effect.die("Unused"),
      complete: () => Effect.die("Unused"),
      findSetup: () => Effect.succeed(Option.none()),
      reconcileWebhook: () => Effect.succeed({ reconciled: 0 }),
      ensureFreshForOrg: ({ orgId }) => {
        options.onRefresh?.(orgId);

        return Effect.succeed([]);
      },
    }),
    Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.make((request) => {
        const document =
          request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "";
        const isAssigneeRequest = document.includes("query ExternalReferenceAssignee(");
        const isTeamCycleRequest = document.includes("query ExternalReferenceTeamCycle(");
        const isEntityRequest =
          isTeamCycleRequest ||
          document.includes("query ExternalReferenceProject(") ||
          document.includes("query ExternalReferenceCycle(");

        const onRequest = isAssigneeRequest ? options.onAssigneeRequest : options.onRequest;

        onRequest?.(request);
        expect(request.url).toBe("https://api.linear.app/graphql");
        expect(request.headers.authorization).toBe("Bearer workspace-token");

        if (options.stall) return Effect.never;

        const entityOrIssueBody = isEntityRequest ? entityBody : issueBody;
        const body = isAssigneeRequest ? assigneeBody : entityOrIssueBody;

        return Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response(JSON.stringify(body), {
              status: (isAssigneeRequest ? options.assigneeStatus : options.status) ?? 200,
              headers: { "content-type": "application/json" },
            }),
          ),
        );
      }),
    ),
  );
};

const resolve = (options: FixtureOptions = {}, url?: string) =>
  Effect.gen(function* () {
    const service = yield* LinearIssues;

    const details = yield* service.resolve({
      orgId: "current_org",
      target: { provider: "linear", identifier: "rei-123", ...(url && { url }) },
    });

    return details.kind === "project" || details.kind === "cycle"
      ? yield* Effect.die("Expected Linear issue details")
      : details;
  }).pipe(Effect.provide(LinearIssues.Default.pipe(Layer.provide(fixture(options)))));

const resolveProject = (options: FixtureOptions = {}, id = "project_1") =>
  Effect.gen(function* () {
    const service = yield* LinearIssues;

    return yield* service.resolveProject({ orgId: "current_org", id });
  }).pipe(Effect.provide(LinearIssues.Default.pipe(Layer.provide(fixture(options)))));

const resolveCycle = (options: FixtureOptions = {}, url?: string, id = "cycle_1") =>
  Effect.gen(function* () {
    const service = yield* LinearIssues;

    return yield* service.resolveCycle({
      orgId: "current_org",
      id,
      ...(url && { url }),
    });
  }).pipe(Effect.provide(LinearIssues.Default.pipe(Layer.provide(fixture(options)))));

const search = (query: string, options: FixtureOptions = {}) =>
  Effect.gen(function* () {
    const service = yield* LinearIssues;

    return yield* service.search({
      orgId: "current_org",
      query,
      filter: options.filter ?? "all",
      memberId: "current_member",
      cursor: options.cursor,
    });
  }).pipe(Effect.provide(LinearIssues.Default.pipe(Layer.provide(fixture(options)))));

describe("LinearIssues.search", () => {
  it.effect("returns native next cursor and preserves query and assigned scope on next page", () =>
    Effect.gen(function* () {
      const first = yield* search("demo", {
        filter: "assigned",
        responseBody: {
          data: {
            organization: { id: "linear_org_1" },
            issues: {
              nodes: [ISSUE],
              pageInfo: { hasNextPage: true, endCursor: "native-cursor-1" },
            },
          },
        },
      });

      expect(first.nextCursor).toBe("native-cursor-1");

      const second = yield* search("demo", {
        filter: "assigned",
        cursor: first.nextCursor ?? undefined,
        onRequest: (request) => {
          expect(request.body._tag).toBe("Uint8Array");

          if (request.body._tag === "Uint8Array") {
            const body = new TextDecoder().decode(request.body.body);

            expect(body).toContain('"after":"native-cursor-1"');
            expect(body).toContain('"title":{"containsIgnoreCase":"demo"}');
            expect(body).toContain('"assignee":{"id":{"eq":"linked_linear_user"}}');
          }
        },
      });

      expect(second.nextCursor).toBeNull();
    }),
  );
  it.effect("rejects malformed or oversized cursors before provider IO", () =>
    Effect.gen(function* () {
      yield* Effect.forEach(["", "space cursor", "x".repeat(1025), "bad\u0000cursor"], (cursor) =>
        search("demo", {
          cursor,
          onRequest: () => expect.unreachable("Invalid cursor must not reach Linear"),
        }).pipe(
          Effect.flip,
          Effect.tap((error) =>
            Effect.sync(() => expect(error._tag).toBe("ExternalReferenceUnavailable")),
          ),
        ),
      );
    }),
  );
  it.effect("rejects an inconsistent provider pagination response", () =>
    Effect.gen(function* () {
      const error = yield* search("demo", {
        responseBody: {
          data: {
            organization: { id: "linear_org_1" },
            issues: { nodes: [], pageInfo: { hasNextPage: true, endCursor: null } },
          },
        },
      }).pipe(Effect.flip);

      expect(error._tag).toBe("ExternalReferenceUnavailable");
    }),
  );
  it.effect("searches recognized URLs and preserves their comment target", () =>
    Effect.gen(function* () {
      const result = yield* search(`${ISSUE.url}#comment-123`, {
        onRequest: (request) => {
          if (request.body._tag === "Uint8Array") {
            const body = new TextDecoder().decode(request.body.body);

            expect(body).toContain('"id":"REI-123"');
            expect(body).toContain("issue(id: $id)");
            expect(body).not.toContain("containsIgnoreCase");
          }
        },
      });

      expect(result.issues[0]?.url).toBe(`${ISSUE.url}#comment-123`);
      const mismatch = yield* search("https://linear.app/other/issue/REI-123").pipe(Effect.flip);

      expect(mismatch._tag).toBe("ExternalReferenceWorkspaceMismatch");
    }),
  );
  it.effect("rejects unsupported or malformed URLs without searching their text", () =>
    Effect.gen(function* () {
      yield* Effect.forEach(
        ["https://example.com/issue/REI-123", "https://linear.app/settings"],
        (query) =>
          search(query, {
            onRequest: () => expect.unreachable("Unsupported URL must not reach Linear"),
          }).pipe(
            Effect.flip,
            Effect.tap((error) =>
              Effect.sync(() => expect(error._tag).toBe("ExternalReferenceInvalidTarget")),
            ),
          ),
      );
    }),
  );
  it.effect("requires linked identity for assigned without making provider requests", () =>
    Effect.gen(function* () {
      const connections = [
        null,
        {
          accountExternalId: "",
          linearProviderSpecifics: { revokedAt: null },
        },
        {
          accountExternalId: null,
          linearProviderSpecifics: { revokedAt: null, email: "same@example.com" },
        },
        { accountExternalId: "linked_linear_user", linearProviderSpecifics: null },
        {
          accountExternalId: "linked_linear_user",
          linearProviderSpecifics: { revokedAt: new Date(0) },
        },
      ];

      yield* Effect.forEach(connections, (personalConnection) =>
        search("", {
          filter: "assigned",
          personalConnection,
          onRequest: () => expect.unreachable("No Linear request without a linked identity"),
        }).pipe(
          Effect.flip,
          Effect.tap((error) =>
            Effect.sync(() => expect(error._tag).toBe("LinearAccountRequired")),
          ),
        ),
      );
    }),
  );
  it.effect("does not inspect personal identity for all or active searches", () =>
    Effect.gen(function* () {
      yield* search("", {
        filter: "all",
        onPersonalRead: () => expect.unreachable("All must not read personal identity"),
        onAssigneeRequest: () => expect.unreachable("All must not verify personal membership"),
      });
      yield* search("", {
        filter: "active",
        onPersonalRead: () => expect.unreachable("Active must not read personal identity"),
        onAssigneeRequest: () => expect.unreachable("Active must not verify personal membership"),
      });
    }),
  );
  it.effect("verifies the linked user with a bounded workspace-token membership query", () =>
    search("", {
      filter: "assigned",
      onAssigneeRequest: (request) => {
        expect(request.headers.authorization).toBe("Bearer workspace-token");
        expect(request.body._tag).toBe("Uint8Array");

        if (request.body._tag === "Uint8Array") {
          const body = new TextDecoder().decode(request.body.body);

          expect(body).toContain("users(first: 1, filter: $filter)");
          expect(body).toContain("organization { id }");
          expect(body).toContain('"filter":{"id":{"eq":"linked_linear_user"}}');
          expect(body).not.toContain("email");
          expect(body).not.toContain("viewer");
        }
      },
    }).pipe(Effect.asVoid),
  );
  it.effect("reports unavailable account membership instead of an empty assigned list", () =>
    Effect.gen(function* () {
      const exit = yield* search("", {
        filter: "assigned",
        assigneeVisible: false,
        onRequest: () => expect.unreachable("Do not search with mismatched personal identity"),
      }).pipe(Effect.exit);

      expect(
        Equal.equals(
          exit,
          Exit.fail(
            new LinearAccountWorkspaceMismatch({
              message:
                "Your linked Linear account is not available in this workspace. Connect an account in the workspace to find your assigned issues.",
            }),
          ),
        ),
      ).toBe(true);
    }),
  );
  it.effect("preserves failures while verifying personal membership", () =>
    Effect.gen(function* () {
      const cases = [
        {
          body: { errors: [{ extensions: { type: "authentication error" } }] },
          tag: "ExternalReferenceDisconnected",
        },
        {
          body: { errors: [{ extensions: { type: "forbidden" } }] },
          tag: "ExternalReferenceNotFound",
        },
        {
          body: { errors: [{ extensions: { code: "RATELIMITED" } }] },
          tag: "ExternalReferenceRateLimited",
        },
        { body: { errors: [{ message: "unknown" }] }, tag: "ExternalReferenceUnavailable" },
        { body: { data: null }, tag: "ExternalReferenceUnavailable" },
        {
          body: { data: { organization: { id: "another_org" }, users: { nodes: [] } } },
          tag: "ExternalReferenceWorkspaceMismatch",
        },
      ];

      yield* Effect.forEach(cases, ({ body, tag }) =>
        search("REI-123", {
          filter: "assigned",
          assigneeResponseBody: body,
          onRequest: () => expect.unreachable("Membership verification must stop failed search"),
        }).pipe(
          Effect.flip,
          Effect.tap((error) => Effect.sync(() => expect(error._tag).toBe(tag))),
        ),
      );
    }),
  );
  it.effect("verifies membership before resolving a moved identifier with assigned filters", () =>
    search("rei-123", { filter: "assigned", issue: MOVED_ISSUE }).pipe(
      Effect.tap((result) =>
        Effect.sync(() =>
          expect(result.issues.map((issue) => issue.identifier)).toEqual(["ENG-456"]),
        ),
      ),
    ),
  );
  it.effect("still requires workspace authorization when personal identity exists", () =>
    Effect.gen(function* () {
      const error = yield* search("", {
        filter: "assigned",
        connected: false,
        onRequest: () => expect.unreachable("No personal token fallback"),
      }).pipe(Effect.flip);

      expect(error._tag).toBe("ExternalReferenceDisconnected");
    }),
  );
  it.effect("preserves GraphQL authentication and permission failures for search and resolve", () =>
    Effect.gen(function* () {
      const cases = [
        { type: "authentication error", tag: "ExternalReferenceDisconnected" },
        { type: "forbidden", tag: "ExternalReferenceNotFound" },
        { type: "internal error", tag: "ExternalReferenceUnavailable" },
      ];

      yield* Effect.forEach(cases, ({ type, tag }) =>
        Effect.gen(function* () {
          const options = {
            status: 200,
            responseBody: {
              data: null,
              errors: [{ message: "private provider detail", extensions: { type } }],
            },
          };
          const searchError = yield* search("demo", options).pipe(Effect.flip);
          const exactSearchError = yield* search("REI-123", options).pipe(Effect.flip);
          const resolveError = yield* resolve(options).pipe(Effect.flip);

          expect(searchError._tag).toBe(tag);
          expect(exactSearchError._tag).toBe(tag);
          expect(resolveError._tag).toBe(tag);
          expect(JSON.stringify([searchError, exactSearchError, resolveError])).not.toContain(
            "private provider detail",
          );
        }),
      );
    }),
  );

  it.effect("does not request reconnection for HTTP permission failures", () =>
    Effect.gen(function* () {
      const searchError = yield* search("demo", { status: 403 }).pipe(Effect.flip);
      const resolveError = yield* resolve({ status: 403 }).pipe(Effect.flip);

      expect(searchError._tag).toBe("ExternalReferenceNotFound");
      expect(resolveError._tag).toBe("ExternalReferenceNotFound");
    }),
  );

  it.effect("treats issue-path entity absence as empty only for exact search", () =>
    Effect.gen(function* () {
      const options = {
        responseBody: { data: null, errors: [MISSING_ISSUE_ERROR] },
      };
      const exact = yield* search("REI-123", options);
      const url = yield* search(ISSUE.url, options);
      const resolutionError = yield* resolve(options).pipe(Effect.flip);
      const titleError = yield* search("demo", options).pipe(Effect.flip);

      expect(exact).toEqual({ issues: [], nextCursor: null });
      expect(url).toEqual({ issues: [], nextCursor: null });
      expect(resolutionError._tag).toBe("ExternalReferenceNotFound");
      expect(titleError._tag).toBe("ExternalReferenceUnavailable");
      expect(JSON.stringify(resolutionError)).not.toContain("private provider detail");
    }),
  );

  it.effect("does not suppress mixed or unrelated GraphQL errors as missing issues", () =>
    Effect.forEach(
      [
        {
          errors: [MISSING_ISSUE_ERROR, { extensions: { type: "authentication error" } }],
          tag: "ExternalReferenceDisconnected",
        },
        {
          errors: [MISSING_ISSUE_ERROR, { extensions: { code: "RATELIMITED" } }],
          tag: "ExternalReferenceRateLimited",
        },
        {
          errors: [MISSING_ISSUE_ERROR, { message: "unknown error" }],
          tag: "ExternalReferenceUnavailable",
        },
        {
          errors: [{ ...MISSING_ISSUE_ERROR, path: ["organization"] }],
          tag: "ExternalReferenceUnavailable",
        },
        {
          errors: [{ ...MISSING_ISSUE_ERROR, path: ["issue", "assignee"] }],
          tag: "ExternalReferenceUnavailable",
        },
        {
          errors: [{ extensions: { code: "ENTITY_NOT_FOUND" } }],
          tag: "ExternalReferenceUnavailable",
        },
        {
          errors: [
            {
              ...MISSING_ISSUE_ERROR,
              extensions: { code: "ENTITY_NOT_FOUND", type: "authentication error" },
            },
          ],
          tag: "ExternalReferenceDisconnected",
        },
        {
          errors: [
            {
              ...MISSING_ISSUE_ERROR,
              extensions: { code: "ENTITY_NOT_FOUND", type: "forbidden" },
            },
          ],
          tag: "ExternalReferenceNotFound",
        },
      ],
      ({ errors, tag }) =>
        Effect.gen(function* () {
          const options = { responseBody: { data: null, errors } };
          const searchError = yield* search("REI-123", options).pipe(Effect.flip);
          const resolveError = yield* resolve(options).pipe(Effect.flip);

          expect(searchError._tag).toBe(tag);
          expect(resolveError._tag).toBe(tag);
          expect(JSON.stringify([searchError, resolveError])).not.toContain(
            "private provider detail",
          );
        }),
    ),
  );

  it.effect("rejects partial exact data alongside a missing issue error", () =>
    Effect.gen(function* () {
      const options = {
        responseBody: {
          data: { organization: { id: "linear_org_1" }, issue: ISSUE },
          errors: [MISSING_ISSUE_ERROR],
        },
      };
      const searchError = yield* search("REI-123", options).pipe(Effect.flip);
      const resolveError = yield* resolve(options).pipe(Effect.flip);

      expect(searchError._tag).toBe("ExternalReferenceUnavailable");
      expect(resolveError._tag).toBe("ExternalReferenceUnavailable");
    }),
  );

  it.effect("recognizes permission failures after unrelated GraphQL errors", () =>
    Effect.gen(function* () {
      const options = {
        responseBody: {
          data: null,
          errors: [
            { message: "unknown failure" },
            { message: "private provider detail", extensions: { type: "forbidden" } },
          ],
        },
      };
      const searchError = yield* search("demo", options).pipe(Effect.flip);
      const resolveError = yield* resolve(options).pipe(Effect.flip);

      expect(searchError._tag).toBe("ExternalReferenceNotFound");
      expect(resolveError._tag).toBe("ExternalReferenceNotFound");
    }),
  );

  it.effect("requests recent issues without a title predicate", () =>
    search("", {
      onRequest: (request) => {
        expect(request.body._tag).toBe("Uint8Array");

        if (request.body._tag === "Uint8Array") {
          const body = new TextDecoder().decode(request.body.body);

          expect(body).toContain("orderBy: updatedAt");
          expect(body).toContain('"variables":{"filter":{}}');
        }
      },
    }).pipe(Effect.asVoid),
  );
  it.effect("applies assigned identity to exact ID search rather than token viewer", () =>
    search("rei-123", {
      filter: "assigned",
      onPersonalRead: (args) =>
        expect(args).toEqual({
          where: {
            memberId: "current_member",
            provider: "Linear",
            member: { organizationId: "current_org" },
          },
          select: {
            accountExternalId: true,
            linearProviderSpecifics: { select: { revokedAt: true } },
          },
        }),
      onRequest: (request) => {
        expect(request.body._tag).toBe("Uint8Array");

        if (request.body._tag === "Uint8Array") {
          const body = new TextDecoder().decode(request.body.body);

          expect(body).toContain('"id":"REI-123"');
          expect(body).toContain("assignee { id name }");
          expect(body).not.toContain("email");
          expect(body).not.toContain("viewer");
        }
      },
    }).pipe(Effect.asVoid),
  );
  it.effect("applies active states to exact ID search", () =>
    search("REI-123", {
      filter: "active",
      onRequest: (request) => {
        expect(request.body._tag).toBe("Uint8Array");

        if (request.body._tag === "Uint8Array") {
          const body = new TextDecoder().decode(request.body.body);

          expect(body).toContain('"id":"REI-123"');
          expect(body).toContain("state { id name type color }");
          expect(body).not.toContain("caller@example.com");
        }
      },
    }).pipe(Effect.asVoid),
  );
  it.effect("bounds a stalled title search", () =>
    Effect.gen(function* () {
      const fiber = yield* search("demo", { stall: true }).pipe(Effect.flip, Effect.fork);

      yield* TestClock.adjust("11 seconds");

      const error = yield* Fiber.join(fiber);

      expect(error._tag).toBe("ExternalReferenceUnavailable");
      expect(error.message).toBe("Linear request timed out");
    }),
  );
  it.effect("rejects responses exceeding the result limit", () =>
    Effect.gen(function* () {
      const error = yield* search("demo", {
        responseBody: {
          data: {
            organization: { id: "linear_org_1" },
            issues: {
              nodes: Array.from({ length: 21 }, () => ISSUE),
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          },
        },
      }).pipe(Effect.flip);

      expect(error._tag).toBe("ExternalReferenceUnavailable");
    }),
  );
  it.effect("returns canonical issue details for a title search", () =>
    Effect.gen(function* () {
      const result = yield* search("demo", {
        onRequest: (request) => {
          expect(request.body._tag).toBe("Uint8Array");

          if (request.body._tag === "Uint8Array") {
            const body = new TextDecoder().decode(request.body.body);

            expect(body).toContain('"title":{"containsIgnoreCase":"demo"}');
            expect(body).toContain("first: 20");
            expect(body).toContain("orderBy: updatedAt");
          }
        },
        responseBody: {
          data: {
            organization: { id: "linear_org_1" },
            issues: { nodes: [ISSUE], pageInfo: { hasNextPage: false, endCursor: null } },
          },
        },
        onRefresh: (orgId) => expect(orgId).toBe("current_org"),
      });

      expect(result.issues).toHaveLength(1);
      expect(result.issues[0]).toMatchObject({
        identifier: "REI-123",
        title: "Demo issue",
        status: "In Progress",
        assignee: "Alex",
      });
    }),
  );
  it.effect("resolves lowercase exact identifiers and treats missing issues as empty", () =>
    Effect.gen(function* () {
      const found = yield* search(" rei-123 ");
      const missing = yield* search("REI-123", { issue: null });

      expect(found.issues[0]?.identifier).toBe("REI-123");
      expect(missing.issues).toEqual([]);
    }),
  );
  it.effect("finds a moved issue by its previous identifier or URL", () =>
    Effect.forEach([" rei-123 ", `${ISSUE.url}#comment-123`], (query) =>
      Effect.gen(function* () {
        const result = yield* search(query, {
          issue: MOVED_ISSUE,
          onRequest: (request) => {
            if (request.body._tag === "Uint8Array") {
              const body = new TextDecoder().decode(request.body.body);

              expect(body).toContain("issue(id: $id)");
              expect(body).toContain("previousIdentifiers");
              expect(body).toContain('"id":"REI-123"');
              expect(body).not.toContain("IssueFilter");
            }
          },
        });

        expect(result.issues).toHaveLength(1);
        expect(result.issues[0]?.identifier).toBe("ENG-456");
        expect(result.issues[0]?.url).toBe(
          query.includes("#") ? `${MOVED_ISSUE.url}#comment-123` : MOVED_ISSUE.url,
        );
        expect(result.nextCursor).toBeNull();
      }),
    ),
  );
  it.effect("enforces assigned scope after a moved issue lookup", () =>
    Effect.gen(function* () {
      const assigned = yield* search("REI-123", { filter: "assigned", issue: MOVED_ISSUE });
      const otherAssignee = yield* search("REI-123", {
        filter: "assigned",
        issue: { ...MOVED_ISSUE, assignee: { id: "other_user", name: "Alex" } },
      });
      const unassigned = yield* search("REI-123", {
        filter: "assigned",
        issue: { ...MOVED_ISSUE, assignee: null },
      });

      expect(assigned.issues).toHaveLength(1);
      expect(otherAssignee).toEqual({ issues: [], nextCursor: null });
      expect(unassigned).toEqual({ issues: [], nextCursor: null });
    }),
  );
  it.effect("enforces active scope after a moved issue lookup", () =>
    Effect.forEach(
      ["triage", "unstarted", "started", "backlog", "completed", "canceled", "duplicate"],
      (type) =>
        Effect.gen(function* () {
          const result = yield* search(`${ISSUE.url}#comment-123`, {
            filter: "active",
            issue: { ...MOVED_ISSUE, state: { ...MOVED_ISSUE.state, type } },
          });

          expect(result.issues).toHaveLength(
            ["triage", "unstarted", "started"].includes(type) ? 1 : 0,
          );
        }),
    ),
  );
  it.effect("keeps archived and trashed issues out of exact search", () =>
    Effect.gen(function* () {
      const archived = yield* search("REI-123", {
        issue: { ...MOVED_ISSUE, archivedAt: "2026-09-10T12:00:00.000Z" },
      });
      const trashed = yield* search("REI-123", {
        issue: { ...MOVED_ISSUE, trashed: true },
      });

      expect(archived.issues).toEqual([]);
      expect(trashed.issues).toEqual([]);
    }),
  );
  it.effect("requires linked identity and workspace authorization for moved issue search", () =>
    Effect.gen(function* () {
      const withoutIdentity = yield* search("REI-123", {
        filter: "assigned",
        personalConnection: null,
        onRequest: () => expect.unreachable("No Linear request without a linked identity"),
      }).pipe(Effect.flip);
      const disconnected = yield* search("REI-123", {
        filter: "assigned",
        connected: false,
        onRequest: () => expect.unreachable("No personal token fallback"),
      }).pipe(Effect.flip);

      expect(withoutIdentity._tag).toBe("LinearAccountRequired");
      expect(disconnected._tag).toBe("ExternalReferenceDisconnected");
    }),
  );
  it.effect("rejects unverified aliases and cross-workspace moved issue URLs", () =>
    Effect.gen(function* () {
      const fakeAlias = yield* search("REI-123", {
        issue: { ...MOVED_ISSUE, previousIdentifiers: ["OTHER-123"] },
      }).pipe(Effect.flip);
      const wrongWorkspace = yield* search("https://linear.app/other/issue/REI-123", {
        issue: MOVED_ISSUE,
      }).pipe(Effect.flip);
      const wrongOrganization = yield* search("REI-123", {
        issue: MOVED_ISSUE,
        organizationId: "other_org",
      }).pipe(Effect.flip);

      expect(fakeAlias._tag).toBe("ExternalReferenceWorkspaceMismatch");
      expect(wrongWorkspace._tag).toBe("ExternalReferenceWorkspaceMismatch");
      expect(wrongOrganization._tag).toBe("ExternalReferenceWorkspaceMismatch");
    }),
  );
  it.effect("rejects mismatched workspace even with zero search results", () =>
    Effect.gen(function* () {
      const error = yield* search("demo", {
        responseBody: {
          data: {
            organization: { id: "other_org" },
            issues: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
          },
        },
      }).pipe(Effect.flip);

      expect(error._tag).toBe("ExternalReferenceWorkspaceMismatch");
    }),
  );
  it.effect("rejects partial results and hides provider error details", () =>
    Effect.gen(function* () {
      const error = yield* search("demo", {
        responseBody: {
          data: {
            organization: { id: "linear_org_1" },
            issues: { nodes: [ISSUE], pageInfo: { hasNextPage: false, endCursor: null } },
          },
          errors: [{ message: "private upstream data" }],
        },
      }).pipe(Effect.flip);

      expect(error._tag).toBe("ExternalReferenceUnavailable");
      expect(JSON.stringify(error)).not.toContain("private upstream data");
    }),
  );
  it.effect("keeps disconnection actionable", () =>
    Effect.gen(function* () {
      const error = yield* search("demo", { connected: false }).pipe(Effect.flip);

      expect(error._tag).toBe("ExternalReferenceDisconnected");
    }),
  );
  it("bounds and trims the search query", () => {
    expect(Schema.decodeUnknownSync(LinearIssueSearchQuery)("  demo  ")).toBe("demo");
    expect(Schema.decodeUnknownSync(LinearIssueSearchQuery)(" ")).toBe("");
    expect(() => Schema.decodeUnknownSync(LinearIssueSearchQuery)("a")).toThrow();
    expect(() => Schema.decodeUnknownSync(LinearIssueSearchQuery)("x".repeat(201))).toThrow();
    const longUrl = `https://linear.app/reintersect/issue/REI-123/${"slug".repeat(100)}`;

    expect(Schema.decodeUnknownSync(LinearIssueSearchQuery)(longUrl)).toBe(longUrl);
    expect(() =>
      Schema.decodeUnknownSync(LinearIssueSearchQuery)(`${longUrl}${"x".repeat(4096)}`),
    ).toThrow();
  });
});

describe("LinearIssues", () => {
  it.effect("resolves verified previous identifiers to canonical details", () =>
    Effect.gen(function* () {
      const byId = yield* resolve({ issue: MOVED_ISSUE });
      const byUrl = yield* resolve({ issue: MOVED_ISSUE }, `${ISSUE.url}#comment-123`);

      expect(byId.identifier).toBe("ENG-456");
      expect(byId.url).toBe(MOVED_ISSUE.url);
      expect(byUrl.identifier).toBe("ENG-456");
      expect(byUrl.url).toBe(`${MOVED_ISSUE.url}#comment-123`);
    }),
  );
  it.effect("rejects unrelated identifiers and noncanonical issue URLs", () =>
    Effect.gen(function* () {
      const unrelated = yield* resolve({
        issue: { ...MOVED_ISSUE, previousIdentifiers: ["OTHER-123"] },
      }).pipe(Effect.flip);
      const noncanonical = yield* resolve({
        issue: { ...MOVED_ISSUE, url: ISSUE.url },
      }).pipe(Effect.flip);
      const wrongWorkspace = yield* resolve(
        { issue: MOVED_ISSUE },
        "https://linear.app/other/issue/REI-123",
      ).pipe(Effect.flip);

      expect(unrelated._tag).toBe("ExternalReferenceWorkspaceMismatch");
      expect(noncanonical._tag).toBe("ExternalReferenceWorkspaceMismatch");
      expect(wrongWorkspace._tag).toBe("ExternalReferenceWorkspaceMismatch");
    }),
  );
  it.effect("sanitizes metadata without breaking issue resolution", () =>
    Effect.gen(function* () {
      const result = yield* resolve({
        issue: {
          ...ISSUE,
          updatedAt: "not a date",
          state: { ...ISSUE.state, type: "future-status", color: "url(https://unsafe.example)" },
        },
      });

      expect(result).toMatchObject({
        statusType: null,
        statusColor: null,
        updatedAt: null,
      });
    }),
  );
  it.effect("bounds an upstream hang and returns a retryable timeout", () =>
    Effect.gen(function* () {
      const fiber = yield* resolve({ stall: true }).pipe(Effect.flip, Effect.fork);

      yield* TestClock.adjust("11 seconds");

      const error = yield* Fiber.join(fiber);

      expect(error._tag).toBe("ExternalReferenceUnavailable");
      expect(error.message).toBe("Linear request timed out");
    }),
  );

  it.effect("does not send an expired token after a contended refresh", () =>
    Effect.gen(function* () {
      const error = yield* resolve({ expiresAt: new Date(-1) }).pipe(Effect.flip);

      expect(error._tag).toBe("ExternalReferenceUnavailable");
      expect(error.message).toContain("refreshing");
    }),
  );
  it.effect("tells the caller to reconnect in Settings once Linear rejected the refresh", () =>
    Effect.gen(function* () {
      const requests: Array<string> = [];
      const options = {
        expiresAt: new Date(-1),
        refreshFailedAt: new Date("2026-10-01T08:00:00.000Z"),
        onRequest: (request: HttpClientRequest.HttpClientRequest) => requests.push(request.url),
      };

      const resolveError = yield* resolve(options).pipe(Effect.flip);
      const searchError = yield* search("demo", options).pipe(Effect.flip);

      expect(resolveError).toMatchObject({
        _tag: "ExternalReferenceDisconnected",
        message: "The Linear connection needs to be reconnected in Settings",
      });
      expect(searchError).toMatchObject({
        _tag: "ExternalReferenceDisconnected",
        message: "The Linear connection needs to be reconnected in Settings",
      });
      expect(requests).toStrictEqual([]);
    }),
  );
  it.effect("refreshes and reads only the caller workspace then returns canonical details", () =>
    Effect.gen(function* () {
      const result = yield* resolve({
        onRefresh: (orgId) => expect(orgId).toBe("current_org"),
        onRead: (args) =>
          expect(args).toMatchObject({
            where: {
              organizationId_provider: { organizationId: "current_org", provider: "Linear" },
            },
          }),
      });

      expect(result).toEqual({
        provider: "linear",
        identifier: "REI-123",
        url: ISSUE.url,
        title: ISSUE.title,
        description: ISSUE.description,
        status: "In Progress",
        assignee: "Alex",
        assigneeId: "linked_linear_user",
        priority: "High",
        project: null,
        projectId: null,
        projectUrl: null,
        statusType: "started",
        statusColor: "#abcdef",
        priorityValue: 2,
        teamName: "Reintersect",
        updatedAt: "2026-09-10T12:00:00.000Z",
        createdAt: null,
        archivedAt: null,
        trashed: false,
        estimate: null,
        dueDate: null,
        parentIdentifier: null,
        previousIdentifiers: [],
        cycle: null,
        labels: [],
        creatorId: null,
        creatorName: null,
        creatorAvatarUrl: null,
      });
    }),
  );

  it.effect("requests and returns planning fields when Linear supplies them", () =>
    Effect.gen(function* () {
      const result = yield* resolve({
        issue: RICH_ISSUE as never,
        onRequest: (request) => {
          expect(request.body._tag).toBe("Uint8Array");

          if (request.body._tag === "Uint8Array") {
            const document = new TextDecoder().decode(request.body.body);

            for (const field of [
              "createdAt",
              "estimate",
              "dueDate",
              "parent { identifier }",
              "creator { id name avatarUrl }",
              "project { id name url }",
              "cycle { id name number startsAt endsAt }",
              "labels(first: 50) { nodes { id name color } }",
            ])
              expect(document).toContain(field);
          }
        },
      });

      expect(result).toMatchObject({
        createdAt: "2026-09-01T08:00:00.000Z",
        estimate: 3,
        dueDate: "2026-10-01",
        parentIdentifier: "REI-100",
        project: "Wave one",
        projectId: "project_1",
        projectUrl: "https://linear.app/reintersect/project/p1",
        cycle: {
          id: "cycle_1",
          name: "Cycle 12",
          number: 12,
          startsAt: "2026-09-01T00:00:00.000Z",
          endsAt: "2026-09-15T00:00:00.000Z",
        },
        labels: [
          { id: "label_1", name: "bug", color: "#eb5757" },
          { id: "label_2", name: "chore", color: null },
        ],
        creatorId: "user_2",
        creatorName: "Bruno St John",
        creatorAvatarUrl: "https://linear.app/avatars/u2.png",
      });
    }),
  );

  it.effect("preserves comment fragment", () =>
    Effect.gen(function* () {
      const result = yield* resolve({}, `${ISSUE.url}#comment-123`);

      expect(result.url).toBe(`${ISSUE.url}#comment-123`);
    }),
  );

  it.effect("refuses a URL from another workspace with the same issue identifier", () =>
    Effect.gen(function* () {
      const error = yield* resolve({}, "https://linear.app/other/issue/REI-123").pipe(Effect.flip);

      expect(error._tag).toBe("ExternalReferenceWorkspaceMismatch");
    }),
  );

  it.effect("refuses a token for a different organization", () =>
    Effect.gen(function* () {
      const error = yield* resolve({ organizationId: "different_org" }).pipe(Effect.flip);

      expect(error._tag).toBe("ExternalReferenceWorkspaceMismatch");
    }),
  );

  it.effect("keeps disconnected workspaces distinct from unavailable issues", () =>
    Effect.gen(function* () {
      const disconnected = yield* resolve({ connected: false }).pipe(Effect.flip);
      const missing = yield* resolve({ issue: null }).pipe(Effect.flip);

      expect(disconnected._tag).toBe("ExternalReferenceDisconnected");
      expect(missing._tag).toBe("ExternalReferenceNotFound");
    }),
  );

  it.effect("does not return partial GraphQL data with errors", () =>
    Effect.gen(function* () {
      const error = yield* resolve({
        responseBody: {
          data: { organization: { id: "linear_org_1" }, issue: ISSUE },
          errors: [{ message: "private provider detail" }],
        },
      }).pipe(Effect.flip);

      expect(error._tag).toBe("ExternalReferenceUnavailable");
      expect(JSON.stringify(error)).not.toContain("private provider detail");
    }),
  );

  it.effect("classifies expired authorization separately from retryable errors", () =>
    Effect.gen(function* () {
      const unauthorized = yield* resolve({ status: 401 }).pipe(Effect.flip);
      const unavailable = yield* resolve({ status: 429 }).pipe(Effect.flip);

      expect(unauthorized).toMatchObject({
        _tag: "ExternalReferenceDisconnected",
        message: "The Linear connection needs to be reconnected in Settings",
      });
      expect(unavailable._tag).toBe("ExternalReferenceRateLimited");
    }),
  );
});

describe("LinearIssues.resolveProject", () => {
  it.effect("returns bounded project details from the connected workspace", () =>
    Effect.gen(function* () {
      const result = yield* resolveProject({
        onRequest: (request) => {
          if (request.body._tag === "Uint8Array")
            expect(new TextDecoder().decode(request.body.body)).toContain('"id":"project_1"');
        },
      });

      expect(result).toEqual({
        provider: "linear",
        kind: "project",
        id: "project_1",
        name: "Wave one",
        url: "https://linear.app/reintersect/project/p1",
        description: "Ship the wave",
        state: "In Progress",
        progress: 0.42,
        lead: "Alex",
        startDate: "2026-09-01",
        targetDate: "2026-10-01",
        teams: ["Reintersect"],
        issueCount: 11,
        leadAvatarUrl: "https://linear.app/avatars/user_1.png",
      });
    }),
  );

  it.effect("leaves optional project metadata null when Linear omits it", () =>
    Effect.gen(function* () {
      const result = yield* resolveProject({
        project: {
          id: "project_1",
          name: "Wave one",
          url: "https://linear.app/reintersect/project/p1",
          description: null,
        },
      });

      expect(result).toMatchObject({
        description: null,
        state: null,
        progress: null,
        lead: null,
        startDate: null,
        targetDate: null,
        teams: [],
        issueCount: null,
      });
    }),
  );

  it.effect("rejects malformed identifiers, other workspaces and missing projects", () =>
    Effect.gen(function* () {
      const invalid = yield* resolveProject(
        { onRequest: () => expect.unreachable("Invalid identifier must not reach Linear") },
        "project 1",
      ).pipe(Effect.flip);
      const mismatch = yield* resolveProject({ organizationId: "different_org" }).pipe(Effect.flip);
      const missing = yield* resolveProject({ project: null }).pipe(Effect.flip);
      const gone = yield* resolveProject({
        entityResponseBody: {
          errors: [{ path: ["project"], extensions: { code: "ENTITY_NOT_FOUND" } }],
        },
      }).pipe(Effect.flip);

      expect(invalid._tag).toBe("ExternalReferenceInvalidTarget");
      expect(mismatch._tag).toBe("ExternalReferenceWorkspaceMismatch");
      expect(missing._tag).toBe("ExternalReferenceNotFound");
      expect(gone._tag).toBe("ExternalReferenceNotFound");
      expect(gone.message).toContain("Project");
    }),
  );

  it.effect("bounds a stalled project read", () =>
    Effect.gen(function* () {
      const fiber = yield* resolveProject({ stall: true }).pipe(Effect.flip, Effect.fork);

      yield* TestClock.adjust("11 seconds");

      expect((yield* Fiber.join(fiber))._tag).toBe("ExternalReferenceUnavailable");
    }),
  );
});

describe("LinearIssues.resolveCycle", () => {
  it.effect("returns cycle details and echoes the reference URL Linear does not expose", () =>
    Effect.gen(function* () {
      const result = yield* resolveCycle({}, "https://linear.app/reintersect/cycle/12");

      expect(result).toEqual({
        provider: "linear",
        kind: "cycle",
        id: "cycle_1",
        name: "Cycle 12",
        number: 12,
        url: "https://linear.app/reintersect/cycle/12",
        startsAt: "2026-09-01T00:00:00.000Z",
        endsAt: "2026-09-15T00:00:00.000Z",
        progress: 0.5,
        team: "Reintersect",
        issueCounts: { total: 9, completed: 5 },
      });
    }),
  );

  it.effect("leaves the URL and burndown counts empty when they are unknown", () =>
    Effect.gen(function* () {
      const result = yield* resolveCycle({
        cycle: {
          id: "cycle_1",
          name: null,
          number: 12,
          startsAt: "2026-09-01T00:00:00.000Z",
          endsAt: "2026-09-15T00:00:00.000Z",
        },
      });

      expect(result).toMatchObject({
        name: null,
        url: null,
        progress: null,
        team: null,
        issueCounts: null,
      });
    }),
  );

  it.effect("keeps missing cycles and other workspaces distinct", () =>
    Effect.gen(function* () {
      const mismatch = yield* resolveCycle({ organizationId: "different_org" }).pipe(Effect.flip);
      const missing = yield* resolveCycle({ cycle: null }).pipe(Effect.flip);

      expect(mismatch._tag).toBe("ExternalReferenceWorkspaceMismatch");
      expect(missing._tag).toBe("ExternalReferenceNotFound");
      expect(missing.message).toContain("Cycle");
    }),
  );

  it.effect("looks a TEAM-n cycle up by team key and number, not by cycle id", () =>
    Effect.gen(function* () {
      const documents: string[] = [];
      const result = yield* resolveCycle(
        {
          onRequest: (request) => {
            if (request.body._tag === "Uint8Array") {
              documents.push(new TextDecoder().decode(request.body.body));
            }
          },
        },
        "https://linear.app/reintersect/team/CUS/cycle/1",
        "CUS-1",
      );

      const cycleRequest = documents.find((document) =>
        document.includes("query ExternalReferenceTeamCycle("),
      );

      expect(cycleRequest).toBeDefined();
      expect(cycleRequest).toContain("team: { key: { eqIgnoreCase: $team } }");
      expect(cycleRequest).toContain("number: { eq: $number }");
      expect(JSON.parse(cycleRequest ?? "{}").variables).toEqual({ team: "CUS", number: 1 });
      expect(documents.some((document) => document.includes("query ExternalReferenceCycle("))).toBe(
        false,
      );
      expect(result).toMatchObject({
        kind: "cycle",
        id: "cycle_1",
        url: "https://linear.app/reintersect/team/CUS/cycle/1",
      });
    }),
  );

  it.effect("reports a TEAM-n cycle the workspace cannot see as not found", () =>
    Effect.gen(function* () {
      const missing = yield* resolveCycle({ cycle: null }, undefined, "CUS-1").pipe(Effect.flip);

      expect(missing._tag).toBe("ExternalReferenceNotFound");
      expect(missing.message).toContain("Cycle");
    }),
  );

  it.effect("keeps the cycle id path for callers that already hold a uuid", () =>
    Effect.gen(function* () {
      const documents: string[] = [];
      yield* resolveCycle({
        onRequest: (request) => {
          if (request.body._tag === "Uint8Array") {
            documents.push(new TextDecoder().decode(request.body.body));
          }
        },
      });

      expect(documents.some((document) => document.includes("query ExternalReferenceCycle("))).toBe(
        true,
      );
      expect(
        documents.some((document) => document.includes("query ExternalReferenceTeamCycle(")),
      ).toBe(false);
    }),
  );
});

const resolveTarget = (target: LinearReferenceTarget, options: FixtureOptions = {}) =>
  Effect.gen(function* () {
    const service = yield* LinearIssues;

    return yield* service.resolve({ orgId: "current_org", target });
  }).pipe(Effect.provide(LinearIssues.Default.pipe(Layer.provide(fixture(options)))));

describe("LinearIssues.resolve dispatch", () => {
  it.effect("keeps an issue target on the issue query", () =>
    Effect.gen(function* () {
      const result = yield* resolveTarget({ provider: "linear", identifier: "REI-123" });

      expect(result).toMatchObject({ provider: "linear", identifier: "REI-123" });
      expect(result.kind).toBeUndefined();
    }),
  );

  it.effect("routes a project target to the project read", () =>
    Effect.gen(function* () {
      const result = yield* resolveTarget({
        provider: "linear",
        kind: "project",
        id: "p1",
        identifier: "wave-one-p1",
        url: "https://linear.app/reintersect/project/wave-one-p1",
      });

      expect(result).toMatchObject({ kind: "project", id: "project_1", name: "Wave one" });
    }),
  );

  it.effect("routes a cycle target to the cycle read and keeps its URL", () =>
    Effect.gen(function* () {
      const result = yield* resolveTarget({
        provider: "linear",
        kind: "cycle",
        id: "REI-12",
        identifier: "REI-12",
        url: "https://linear.app/reintersect/team/REI/cycle/12",
      });

      expect(result).toMatchObject({
        kind: "cycle",
        id: "cycle_1",
        url: "https://linear.app/reintersect/team/REI/cycle/12",
      });
    }),
  );
});
