import type { HttpClient } from "@effect/platform";
import type { ConnectorResourceLink } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { memorySourceLabel } from "@reintersect/agent-memory/search";
import { PrismaService } from "@reintersect/database";
import { connectorResourceLabel } from "@reintersect/effect/schema";
import {
  ConnectorResources,
  GithubReferences,
  GranolaClient,
  GranolaReferences,
  LinearIssues,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import {
  AppSecretsEncryptionTestLayer,
  jsonResponse,
  type RecordedHttpRequest,
  ReferenceProvidersTestLayer,
  recordingHttpClient,
  redirectResponse,
} from "@reintersect/effect/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { ensureConnectorResources } from "#memory/connectorResourceFetch";
import {
  connectorResourceResolveDue,
  resolveConnectorResource,
} from "#memory/connectorResourceResolve";
import { ConnectorSchedulerLive } from "#memory/connectorScheduler";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const PULL_REQUEST_REF = "github:pr:reintersect/reintersect#12";
const PULL_REQUEST_URL = "https://github.com/reintersect/reintersect/pull/12";
const ISSUE_REF = "linear:issue:ABC-123";
const ISSUE_URL = "https://linear.app/reintersect/issue/ABC-123";
const DOCUMENT_ID = "b383cc51-5acb-4218-81ce-b4ad668881e1";
const NOTE_ID = "not_YIIGhgcwCeuFNT";
const DOCUMENT_REF = `granola:doc:${DOCUMENT_ID}`;
const NOTE_REF = `granola:note:${NOTE_ID}`;
const MEETING_REF = `granola:meeting:${NOTE_ID}:2026-09-18`;
const DOCUMENT_URL = `https://notes.granola.ai/d/${DOCUMENT_ID}`;
const SHARE_TOKEN = "7c874ba8-daeb-4dd2-b395-5ee2d4c55118";
const SHARE_REF = `granola:share:${SHARE_TOKEN}`;
const SHARE_TOKEN_URL = `https://notes.granola.ai/t/${SHARE_TOKEN}`;
const RESOLVE_POST_ID = "resolve-granola-post";
const COMMENT_REF = "linear:comment:ABC-123:comment_1";

const pullRequestLink: ConnectorResourceLink = {
  provider: "Github",
  externalRef: PULL_REQUEST_REF,
  url: PULL_REQUEST_URL,
};

const issueLink: ConnectorResourceLink = {
  provider: "Linear",
  externalRef: ISSUE_REF,
  url: ISSUE_URL,
};

const documentLink: ConnectorResourceLink = {
  provider: "Granola",
  externalRef: DOCUMENT_REF,
  url: DOCUMENT_URL,
};

const shareLink: ConnectorResourceLink = {
  provider: "Granola",
  externalRef: SHARE_REF,
  url: SHARE_TOKEN_URL,
};

const noteOwner = { name: "Bruno St John", email: "bruno@reintersect.com" };

const noteSummary = {
  id: NOTE_ID,
  object: "note",
  title: "Investor pitch framing",
  owner: noteOwner,
  created_at: "2026-09-18T18:38:13.906Z",
  updated_at: "2026-09-21T15:59:38.410Z",
};

const notesPage = { notes: [noteSummary], hasMore: false, cursor: null };

const noteBody = {
  ...noteSummary,
  web_url: DOCUMENT_URL,
  calendar_event: null,
  attendees: [noteOwner],
  folder_membership: [],
  space_membership: [{ id: "spa_dPwjXQCnwXOfDp", object: "space", name: "Reintersect" }],
  summary_text: "Reintersect is the central node specialist tools connect to.",
  summary_markdown: "# Investor pitch framing",
  private_notes_text: null,
  private_notes_markdown: null,
  transcript: null,
};

interface GranolaLayerOptions {
  readonly sent: Array<RecordedHttpRequest>;
  readonly shareDestination?: string;
}

const granolaReply = (url: string, shareDestination: string) =>
  url.startsWith(SHARE_TOKEN_URL)
    ? redirectResponse(shareDestination)
    : jsonResponse(url.endsWith("/v1/notes") ? notesPage : noteBody);

const granolaLayerWith = ({ sent, shareDestination = DOCUMENT_URL }: GranolaLayerOptions) =>
  recordingHttpClient({
    sent,
    reply: (request) => granolaReply(request.url, shareDestination),
  });

const granolaLayer = (sent: Array<RecordedHttpRequest>) => granolaLayerWith({ sent });

const pullRequestBody = {
  number: 12,
  title: "Cap the memory window",
  body: "The extraction window now stops at 60000 characters.",
  html_url: PULL_REQUEST_URL,
  state: "closed",
  merged: true,
  merged_at: "2026-09-17T09:00:00.000Z",
  draft: false,
  created_at: "2026-09-15T10:00:00.000Z",
  updated_at: "2026-09-17T10:00:00.000Z",
  user: { login: "brunostjohn", name: "Bruno St John", avatar_url: "https://avatars/1" },
  base: { ref: "dev", repo: { full_name: "reintersect/reintersect" } },
  head: { ref: "memory-window", sha: "a".repeat(40) },
  additions: 30,
  deletions: 4,
  changed_files: 2,
};

const LINEAR_ORG_ID = "linear_org_1";

const issueBody = {
  identifier: "ABC-123",
  previousIdentifiers: [],
  title: "Link Linear teams to circles",
  description: "One Linear team maps onto one circle.",
  url: ISSUE_URL,
  createdAt: "2026-09-16T10:00:00.000Z",
  updatedAt: "2026-09-17T10:00:00.000Z",
  archivedAt: null,
  trashed: false,
  priority: 2,
  priorityLabel: "High",
  state: { id: "state_1", name: "In Progress", type: "started", color: "#abcdef" },
  team: { name: "Reintersect" },
  assignee: null,
  project: null,
};

const issueResponse = {
  data: { organization: { id: LINEAR_ORG_ID }, issue: issueBody },
};

const githubReply = (request: { readonly url: string }) =>
  request.url.endsWith("/pulls/12")
    ? jsonResponse(pullRequestBody)
    : jsonResponse({ message: "Not Found" }, 404);

const IntegrationsStub = Layer.succeed(WorkspaceIntegrations, {
  ensureFreshForOrg: () => Effect.succeed([]),
} as never);

const dbLayer = createAllDbsLayer({ seed: true });

const testLayerWith = (http: Layer.Layer<HttpClient.HttpClient>) => {
  const granolaClient = GranolaClient.Default.pipe(Layer.provide(http));
  const providerDependencies = Layer.mergeAll(
    dbLayer,
    IntegrationsStub,
    http,
    AppSecretsEncryptionTestLayer,
  );
  const fetchers = Layer.mergeAll(
    GithubReferences.Default.pipe(Layer.provide(providerDependencies)),
    LinearIssues.Default.pipe(Layer.provide(providerDependencies)),
    GranolaReferences.Default.pipe(Layer.provide(Layer.merge(providerDependencies, granolaClient))),
    ReferenceProvidersTestLayer,
  );

  return Layer.mergeAll(
    dbLayer,
    IntegrationsStub,
    ConnectorSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
    granolaClient,
    ConnectorResources.Default.pipe(Layer.provide(Layer.merge(dbLayer, fetchers))),
  );
};

const seedGithubIntegration = Effect.fn("test.seedGithubIntegration")(function* () {
  const db = yield* PrismaService;

  yield* db.workspaceIntegration.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Github",
      status: "Active",
      githubProviderSpecifics: {
        create: {
          installationId: "991122",
          accessToken: "ghs_installation_token",
          expiresAt: new Date(9_999_999_999_999),
        },
      },
    },
  });
});

const seedLinearIntegration = Effect.fn("test.seedLinearIntegration")(function* () {
  const db = yield* PrismaService;

  yield* db.workspaceIntegration.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Linear",
      status: "Active",
      accountExternalId: LINEAR_ORG_ID,
      linearProviderSpecifics: {
        create: { accessToken: "lin_app_token", refreshToken: "lin_refresh_token" },
      },
    },
  });
});

const seedMeetingRecord = Effect.fn("test.seedMeetingRecord")(function* () {
  const db = yield* PrismaService;

  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Granola",
      externalRef: MEETING_REF,
      url: DOCUMENT_URL,
      title: "Investor pitch framing",
      description: "",
      details: { _tag: "granola", noteId: NOTE_ID, folderIds: [] },
      syncedAt: new Date("2026-09-21T16:00:00.000Z"),
    },
  });
});

const seedResolvePost = Effect.fn("test.seedResolvePost")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: RESOLVE_POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: { type: "doc", content: [] },
      content: { type: "doc", content: [] },
    },
  });
});

const seedGranolaIntegration = Effect.fn("test.seedGranolaIntegration")(function* () {
  const db = yield* PrismaService;

  yield* db.workspaceIntegration.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Granola",
      status: "Active",
      granolaProviderSpecifics: { create: { accessToken: "grn_workspace_key" } },
    },
  });
});

const records = Effect.fn("test.records")(function* () {
  const db = yield* PrismaService;

  return yield* db.connectorResource.findMany({
    select: {
      authorLogin: true,
      authorName: true,
      authorAvatarUrl: true,
      description: true,
      details: true,
      externalRef: true,
      state: true,
      syncedAt: true,
      title: true,
      url: true,
    },
    orderBy: { externalRef: "asc" },
  });
});

const ensure = (links: ReadonlyArray<ConnectorResourceLink>) =>
  ensureConnectorResources({ links, organizationId: REINTERSECT_ORG_ID });

const scheduledRefreshes = Effect.map(
  BackgroundJobsTest,
  (scheduled) => scheduled.getScheduledJobs,
).pipe(
  Effect.flatten,
  Effect.map((jobs) => jobs.filter(({ jobId }) => jobId === "refresh-reference-contexts")),
);

describe("ensureConnectorResources", () => {
  it.effect(
    "reads a pull request from GitHub the first time a conversation binds it",
    () => {
      const sent: Array<RecordedHttpRequest> = [];

      return Effect.gen(function* () {
        yield* seedGithubIntegration();

        yield* ensure([pullRequestLink]);

        expect(yield* records()).toMatchObject([
          {
            authorAvatarUrl: "https://avatars/1",
            authorLogin: "brunostjohn",
            authorName: null,
            description: "The extraction window now stops at 60000 characters.",
            details: {
              _tag: "github",
              repositoryFullName: "reintersect/reintersect",
              number: 12,
              merged: true,
              draft: false,
              baseRef: "dev",
              headRef: "memory-window",
            },
            externalRef: PULL_REQUEST_REF,
            state: "merged",
            title: "Cap the memory window",
            url: PULL_REQUEST_URL,
          },
        ]);
        expect(sent[0]?.url).toBe("https://api.github.com/repos/reintersect/reintersect/pulls/12");
        expect(sent[0]?.authorization).toBe("Bearer ghs_installation_token");
      }).pipe(Effect.provide(testLayerWith(recordingHttpClient({ sent, reply: githubReply }))));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "reads an issue from Linear the first time a conversation binds it",
    () => {
      const sent: Array<RecordedHttpRequest> = [];

      return Effect.gen(function* () {
        yield* seedLinearIntegration();

        yield* ensure([issueLink]);

        expect(yield* records()).toMatchObject([
          {
            authorLogin: null,
            authorName: null,
            description: "One Linear team maps onto one circle.",
            details: { _tag: "linear", identifier: "ABC-123", stateType: "started" },
            externalRef: ISSUE_REF,
            state: "In Progress",
            title: "Link Linear teams to circles",
          },
        ]);
        expect(sent[0]?.authorization).toBe("Bearer lin_app_token");
      }).pipe(
        Effect.provide(
          testLayerWith(recordingHttpClient({ sent, reply: () => jsonResponse(issueResponse) })),
        ),
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "writes a placeholder when the provider refuses the read",
    () =>
      Effect.gen(function* () {
        yield* seedGithubIntegration();

        yield* ensure([pullRequestLink]);

        expect(yield* records()).toMatchObject([
          {
            description: "",
            externalRef: PULL_REQUEST_REF,
            state: null,
            syncedAt: null,
            title: "Pull request reintersect/reintersect#12",
            url: PULL_REQUEST_URL,
          },
        ]);
      }).pipe(
        Effect.provide(
          testLayerWith(
            recordingHttpClient({
              sent: [],
              reply: () => jsonResponse({ message: "Not Found" }, 404),
            }),
          ),
        ),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "writes a placeholder when the workspace has no integration for the provider",
    () => {
      const sent: Array<RecordedHttpRequest> = [];

      return Effect.gen(function* () {
        yield* ensure([pullRequestLink]);

        expect(yield* records()).toMatchObject([{ syncedAt: null }]);
        expect(sent).toStrictEqual([]);
      }).pipe(Effect.provide(testLayerWith(recordingHttpClient({ sent, reply: githubReply }))));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a title a webhook already wrote when the provider read fails",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedGithubIntegration();
        yield* db.connectorResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Github",
            externalRef: PULL_REQUEST_REF,
            url: PULL_REQUEST_URL,
            title: "Cap the memory window",
            description: "A comment webhook wrote this.",
            details: { _tag: "github", repositoryFullName: "reintersect/reintersect", number: 12 },
          },
        });

        yield* ensure([pullRequestLink]);

        expect(yield* records()).toMatchObject([
          {
            description: "A comment webhook wrote this.",
            syncedAt: null,
            title: "Cap the memory window",
          },
        ]);
      }).pipe(
        Effect.provide(
          testLayerWith(
            recordingHttpClient({
              sent: [],
              reply: () => jsonResponse({ message: "Server error" }, 500),
            }),
          ),
        ),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "asks for one sync per placeholder it writes",
    () =>
      Effect.gen(function* () {
        const scheduled = yield* BackgroundJobsTest;

        yield* ensure([pullRequestLink]);

        expect(yield* scheduled.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "sync-connector-resource",
            payload: {
              organizationId: REINTERSECT_ORG_ID,
              externalRef: PULL_REQUEST_REF,
              reason: "placeholder",
            },
          }),
        );
      }).pipe(Effect.provide(testLayerWith(recordingHttpClient({ sent: [], reply: githubReply })))),
    { timeout: 60_000 },
  );

  it.effect(
    "asks for a context refresh when a placeholder resolves into a different record",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedGithubIntegration();
        yield* db.connectorResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Github",
            externalRef: PULL_REQUEST_REF,
            url: PULL_REQUEST_URL,
            title: connectorResourceLabel(PULL_REQUEST_REF),
            description: "",
            details: { _tag: "github", repositoryFullName: "reintersect/reintersect", number: 12 },
          },
        });

        yield* ensure([pullRequestLink]);
        yield* db.connectorResource.update({
          where: {
            organizationId_externalRef: {
              organizationId: REINTERSECT_ORG_ID,
              externalRef: PULL_REQUEST_REF,
            },
          },
          data: { syncedAt: null },
        });
        yield* ensure([pullRequestLink]);

        expect(yield* scheduledRefreshes).toEqual([
          expect.objectContaining({
            payload: { organizationId: REINTERSECT_ORG_ID, externalRef: PULL_REQUEST_REF },
            options: expect.objectContaining({ delay: 30_000 }),
          }),
        ]);
      }).pipe(Effect.provide(testLayerWith(recordingHttpClient({ sent: [], reply: githubReply })))),
    { timeout: 60_000 },
  );

  it.effect(
    "asks for nothing when every record came back synchronized",
    () =>
      Effect.gen(function* () {
        const scheduled = yield* BackgroundJobsTest;

        yield* seedGithubIntegration();
        yield* ensure([pullRequestLink]);

        expect(yield* scheduled.getScheduledJobs).toStrictEqual([]);
      }).pipe(Effect.provide(testLayerWith(recordingHttpClient({ sent: [], reply: githubReply })))),
    { timeout: 60_000 },
  );

  it.effect(
    "never reads a record the worker already synchronized",
    () => {
      const sent: Array<RecordedHttpRequest> = [];

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedGithubIntegration();
        yield* db.connectorResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Github",
            externalRef: PULL_REQUEST_REF,
            url: PULL_REQUEST_URL,
            title: "Already read",
            description: "",
            details: { _tag: "github", repositoryFullName: "reintersect/reintersect", number: 12 },
            syncedAt: new Date("2026-09-17T10:00:00.000Z"),
          },
        });

        yield* ensure([pullRequestLink]);

        expect(yield* records()).toMatchObject([{ title: "Already read" }]);
        expect(sent).toStrictEqual([]);
      }).pipe(Effect.provide(testLayerWith(recordingHttpClient({ sent, reply: githubReply }))));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "walks the note pages to bind a Granola share link to its API note",
    () => {
      const sent: Array<RecordedHttpRequest> = [];

      return Effect.gen(function* () {
        yield* seedGranolaIntegration();

        yield* ensure([documentLink]);

        expect(yield* records()).toMatchObject([
          {
            details: { _tag: "granola", noteId: NOTE_ID, folderIds: [] },
            externalRef: NOTE_REF,
            title: "Investor pitch framing",
            url: DOCUMENT_URL,
          },
        ]);
        expect(sent[0]?.authorization).toBe("Bearer grn_workspace_key");
        expect(sent[0]?.url).toBe("https://public-api.granola.ai/v1/notes");
      }).pipe(Effect.provide(testLayerWith(granolaLayer(sent))));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "follows a bare share token to the note record it already points at",
    () => {
      const sent: Array<RecordedHttpRequest> = [];

      return Effect.gen(function* () {
        yield* seedGranolaIntegration();
        yield* seedMeetingRecord();

        const bound = yield* ensure([shareLink]);

        expect(bound.map(({ externalRef }) => externalRef)).toStrictEqual([MEETING_REF]);
        expect((yield* records()).map(({ externalRef }) => externalRef)).toStrictEqual([
          MEETING_REF,
        ]);
        expect(sent.map(({ url }) => url)).toStrictEqual([SHARE_TOKEN_URL]);
      }).pipe(Effect.provide(testLayerWith(granolaLayer(sent))));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "walks the note pages for a bare share token no record holds yet",
    () => {
      const sent: Array<RecordedHttpRequest> = [];

      return Effect.gen(function* () {
        yield* seedGranolaIntegration();

        yield* ensure([shareLink]);

        expect(yield* records()).toMatchObject([
          {
            details: { _tag: "granola", noteId: NOTE_ID, folderIds: [] },
            externalRef: NOTE_REF,
            title: "Investor pitch framing",
            url: DOCUMENT_URL,
          },
        ]);
        expect(sent.map(({ url }) => url)).toStrictEqual([
          SHARE_TOKEN_URL,
          "https://public-api.granola.ai/v1/notes",
          `https://public-api.granola.ai/v1/notes/${NOTE_ID}`,
        ]);
      }).pipe(Effect.provide(testLayerWith(granolaLayer(sent))));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a bare share token that names no document as a placeholder the resolver retries",
    () => {
      const sent: Array<RecordedHttpRequest> = [];

      return Effect.gen(function* () {
        const scheduled = yield* BackgroundJobsTest;

        yield* seedGranolaIntegration();

        const bound = yield* ensure([shareLink]);

        expect(bound.map(({ externalRef }) => externalRef)).toStrictEqual([SHARE_REF]);
        expect(yield* records()).toMatchObject([
          {
            details: { _tag: "granola", folderIds: [] },
            externalRef: SHARE_REF,
            syncedAt: null,
            title: "Meeting notes",
            url: SHARE_TOKEN_URL,
          },
        ]);
        expect(yield* scheduled.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "sync-connector-resource",
            payload: {
              organizationId: REINTERSECT_ORG_ID,
              externalRef: SHARE_REF,
              reason: "placeholder",
            },
          }),
        );
      }).pipe(
        Effect.provide(
          testLayerWith(granolaLayerWith({ sent, shareDestination: "https://notes.granola.ai/" })),
        ),
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "reuses the note record a share link already points at",
    () => {
      const sent: Array<RecordedHttpRequest> = [];

      return Effect.gen(function* () {
        yield* seedGranolaIntegration();
        yield* seedMeetingRecord();

        const bound = yield* ensure([documentLink]);

        expect(bound.map(({ externalRef }) => externalRef)).toStrictEqual([MEETING_REF]);
        expect((yield* records()).map(({ externalRef }) => externalRef)).toStrictEqual([
          MEETING_REF,
        ]);
        expect(sent).toStrictEqual([]);
      }).pipe(Effect.provide(testLayerWith(granolaLayer(sent))));
    },
    { timeout: 60_000 },
  );
});

describe("resolveConnectorResource", () => {
  const documentCandidate = {
    details: { _tag: "granola", folderIds: [] },
    externalRef: DOCUMENT_REF,
    goneAt: null,
    organizationId: REINTERSECT_ORG_ID,
    provider: "Granola",
    resolveAttemptedAt: null,
    resolveAttempts: 0,
    state: null,
    url: DOCUMENT_URL,
  } as const;

  it.effect(
    "migrates a share link placeholder onto the note record and moves its binding",
    () => {
      const sent: Array<RecordedHttpRequest> = [];

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedGranolaIntegration();
        yield* seedMeetingRecord();
        yield* seedResolvePost();
        yield* db.connectorResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Granola",
            externalRef: DOCUMENT_REF,
            url: DOCUMENT_URL,
            title: "Meeting notes",
            description: "",
            details: { _tag: "granola", folderIds: [] },
          },
        });
        yield* db.postResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            postId: RESOLVE_POST_ID,
            provider: "Granola",
            externalRef: DOCUMENT_REF,
            boundBy: "post",
          },
        });

        const outcome = yield* resolveConnectorResource({
          candidate: documentCandidate,
          now: new Date("2026-09-22T10:00:00.000Z"),
        });

        expect(outcome).toBe("synced");
        expect((yield* records()).map(({ externalRef }) => externalRef)).toStrictEqual([
          MEETING_REF,
        ]);
        expect(
          yield* db.postResource.findMany({
            where: { postId: RESOLVE_POST_ID },
            select: { externalRef: true },
          }),
        ).toStrictEqual([{ externalRef: MEETING_REF }]);
        expect(sent.map(({ url }) => url)).toStrictEqual([
          `https://public-api.granola.ai/v1/notes/${NOTE_ID}`,
        ]);
      }).pipe(Effect.provide(testLayerWith(granolaLayer(sent))));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "renames a share link placeholder onto the note reference it resolves to",
    () => {
      const sent: Array<RecordedHttpRequest> = [];

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedGranolaIntegration();
        yield* seedResolvePost();
        yield* db.connectorResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Granola",
            externalRef: DOCUMENT_REF,
            url: DOCUMENT_URL,
            title: "Meeting notes",
            description: "",
            details: { _tag: "granola", folderIds: [] },
          },
        });
        yield* db.postResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            postId: RESOLVE_POST_ID,
            provider: "Granola",
            externalRef: DOCUMENT_REF,
            boundBy: "post",
          },
        });

        const outcome = yield* resolveConnectorResource({
          candidate: documentCandidate,
          now: new Date("2026-09-22T10:00:00.000Z"),
        });

        expect(outcome).toBe("synced");
        expect(yield* records()).toMatchObject([
          {
            details: { _tag: "granola", noteId: NOTE_ID, folderIds: [] },
            externalRef: NOTE_REF,
            title: "Investor pitch framing",
          },
        ]);
        expect((yield* scheduledRefreshes).map(({ payload }) => payload)).toEqual([
          { organizationId: REINTERSECT_ORG_ID, externalRef: NOTE_REF },
        ]);
        expect(
          yield* db.postResource.findMany({
            where: { postId: RESOLVE_POST_ID },
            select: { externalRef: true },
          }),
        ).toStrictEqual([{ externalRef: NOTE_REF }]);
      }).pipe(Effect.provide(testLayerWith(granolaLayer(sent))));
    },
    { timeout: 60_000 },
  );
});

describe("resolveConnectorResource with a bare share token", () => {
  const shareCandidate = {
    details: { _tag: "granola", folderIds: [] },
    externalRef: SHARE_REF,
    goneAt: null,
    organizationId: REINTERSECT_ORG_ID,
    provider: "Granola",
    resolveAttemptedAt: null,
    resolveAttempts: 0,
    state: null,
    url: SHARE_TOKEN_URL,
  } as const;

  const seedSharePlaceholder = Effect.fn("test.seedSharePlaceholder")(function* () {
    const db = yield* PrismaService;

    yield* db.connectorResource.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        provider: "Granola",
        externalRef: SHARE_REF,
        url: SHARE_TOKEN_URL,
        title: "Meeting notes",
        description: "",
        details: { _tag: "granola", folderIds: [] },
      },
    });
  });

  it.effect(
    "migrates a bare share token placeholder onto the note record it redirects to",
    () => {
      const sent: Array<RecordedHttpRequest> = [];

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedGranolaIntegration();
        yield* seedMeetingRecord();
        yield* seedResolvePost();
        yield* seedSharePlaceholder();
        yield* db.postResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            postId: RESOLVE_POST_ID,
            provider: "Granola",
            externalRef: SHARE_REF,
            boundBy: "post",
          },
        });

        const outcome = yield* resolveConnectorResource({
          candidate: shareCandidate,
          now: new Date("2026-09-22T10:00:00.000Z"),
        });

        expect(outcome).toBe("synced");
        expect((yield* records()).map(({ externalRef }) => externalRef)).toStrictEqual([
          MEETING_REF,
        ]);
        expect(
          yield* db.postResource.findMany({
            where: { postId: RESOLVE_POST_ID },
            select: { externalRef: true },
          }),
        ).toStrictEqual([{ externalRef: MEETING_REF }]);
        expect(sent[0]?.url).toBe(SHARE_TOKEN_URL);
      }).pipe(Effect.provide(testLayerWith(granolaLayer(sent))));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "counts an attempt and waits when the share page names no document yet",
    () => {
      const sent: Array<RecordedHttpRequest> = [];

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedGranolaIntegration();
        yield* seedSharePlaceholder();

        const outcome = yield* resolveConnectorResource({
          candidate: shareCandidate,
          now: new Date("2026-09-22T10:00:00.000Z"),
        });

        expect(outcome).toBe("failed");
        expect(
          yield* db.connectorResource.findMany({
            select: { externalRef: true, resolveAttempts: true, syncedAt: true },
          }),
        ).toStrictEqual([
          {
            externalRef: SHARE_REF,
            resolveAttempts: 1,
            syncedAt: null,
          },
        ]);
        expect(sent.map(({ url }) => url)).toStrictEqual([SHARE_TOKEN_URL]);
      }).pipe(
        Effect.provide(
          testLayerWith(granolaLayerWith({ sent, shareDestination: "https://notes.granola.ai/" })),
        ),
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "counts an attempt and skips a reference no provider target names",
    () => {
      const sent: Array<RecordedHttpRequest> = [];

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedLinearIntegration();
        yield* db.connectorResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Linear",
            externalRef: COMMENT_REF,
            url: ISSUE_URL,
            title: "Comment on ABC-123",
            description: "",
            details: { _tag: "linear", kind: "comment", identifier: "ABC-123" },
          },
        });

        const outcome = yield* resolveConnectorResource({
          candidate: {
            details: { _tag: "linear", kind: "comment", identifier: "ABC-123" },
            externalRef: COMMENT_REF,
            goneAt: null,
            organizationId: REINTERSECT_ORG_ID,
            provider: "Linear",
            resolveAttemptedAt: null,
            resolveAttempts: 0,
            state: null,
            url: ISSUE_URL,
          },
          now: new Date("2026-09-22T10:00:00.000Z"),
        });

        expect(outcome).toBe("skipped");
        expect(
          yield* db.connectorResource.findMany({
            select: { externalRef: true, resolveAttempts: true, syncedAt: true },
          }),
        ).toStrictEqual([{ externalRef: COMMENT_REF, resolveAttempts: 1, syncedAt: null }]);
        expect(sent).toStrictEqual([]);
      }).pipe(
        Effect.provide(
          testLayerWith(recordingHttpClient({ sent, reply: () => jsonResponse(issueResponse) })),
        ),
      );
    },
    { timeout: 60_000 },
  );

  it("stays due again once the counted attempt's backoff has passed", () => {
    const candidate = {
      provider: "Github" as const,
      resolveAttemptedAt: new Date("2026-09-22T10:00:00.000Z"),
      resolveAttempts: 1,
    };

    expect(
      connectorResourceResolveDue({ candidate, now: new Date("2026-09-22T10:05:00.000Z") }),
    ).toBe(false);
    expect(
      connectorResourceResolveDue({ candidate, now: new Date("2026-09-22T10:11:00.000Z") }),
    ).toBe(true);
  });

  it("backs web placeholders off by the hour and never re-resolves Reintersect records", () => {
    const attempted = {
      resolveAttemptedAt: new Date("2026-09-22T10:00:00.000Z"),
      resolveAttempts: 1,
    };
    const web = { ...attempted, provider: "Web" as const };
    const reintersect = { ...attempted, provider: "Reintersect" as const };

    expect(
      connectorResourceResolveDue({ candidate: web, now: new Date("2026-09-22T10:30:00.000Z") }),
    ).toBe(false);
    expect(
      connectorResourceResolveDue({ candidate: web, now: new Date("2026-09-22T11:00:00.000Z") }),
    ).toBe(true);
    expect(
      connectorResourceResolveDue({
        candidate: reintersect,
        now: new Date("2027-09-22T10:00:00.000Z"),
      }),
    ).toBe(false);
    expect(
      connectorResourceResolveDue({
        candidate: { ...reintersect, resolveAttemptedAt: null },
        now: new Date("2026-09-22T10:00:00.000Z"),
      }),
    ).toBe(true);
  });
});

describe("connectorResourceLabel", () => {
  const provenanceLabel = (externalRef: string) =>
    memorySourceLabel({
      sourceKind: "connector",
      externalRef,
      call: null,
      codingSession: null,
      conversation: null,
      post: null,
      reply: null,
    });

  it("names a reference the same way memory provenance does", () => {
    const refs = [
      PULL_REQUEST_REF,
      ISSUE_REF,
      "granola:note:note_1",
      "granola:meeting:note_1:2026-09-17",
      DOCUMENT_REF,
      SHARE_REF,
    ];

    for (const ref of refs) {
      expect(connectorResourceLabel(ref)).toBe(provenanceLabel(ref));
    }
  });
});
