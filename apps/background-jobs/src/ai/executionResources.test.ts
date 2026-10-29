import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { conversationPath } from "@reintersect/effect/schema";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { executionBriefContext, loadExecutionResources } from "#ai/executionResources";

const POST_ID = "post-origin";
const USER = { memberId: "member-1", orgId: "organization-1", userId: "user-1" };

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const resourceRows = [
  {
    boundBy: "related",
    externalRef: "github:pr:reintersect/app#412",
    provider: "Github",
    reason: "Both change the onboarding flow.",
    resource: {
      authorLogin: "brunostjohn",
      authorName: null,
      description: "Rewrites the onboarding flow end to end.",
      details: { _tag: "github", kind: "pull_request", number: 412 },
      goneAt: null,
      state: "open",
      title: "Rewrite onboarding",
      url: "https://github.com/reintersect/app/pull/412",
    },
  },
  {
    boundBy: "post",
    externalRef: "linear:issue:REI-42",
    provider: "Linear",
    reason: null,
    resource: {
      authorLogin: null,
      authorName: "Fabia Costa",
      description: "  Onboarding drops members on step three.  ",
      details: { _tag: "linear", kind: "issue", stateType: "started" },
      goneAt: null,
      state: "In Progress",
      title: "REI-42 Onboarding drop-off",
      url: "https://linear.app/reintersect/issue/REI-42",
    },
  },
  {
    boundBy: "write_back",
    externalRef: "granola:meeting:abc:2026-09-01",
    provider: "Granola",
    reason: null,
    resource: {
      authorLogin: null,
      authorName: null,
      description: "",
      details: { _tag: "granola", folderIds: [] },
      goneAt: null,
      state: null,
      title: "",
      url: "javascript:alert(1)",
    },
  },
];

interface KindRowOverrides {
  readonly goneAt?: Date;
  readonly state?: string;
  readonly title?: string;
}

const kindRow = (
  externalRef: string,
  provider: string,
  details: unknown,
  overrides: KindRowOverrides = {},
) => ({
  boundBy: "post",
  externalRef,
  provider,
  reason: null,
  resource: {
    authorLogin: null,
    authorName: null,
    description: "",
    details,
    goneAt: overrides.goneAt ?? null,
    state: overrides.state ?? null,
    title: overrides.title ?? "Item",
    url: "https://example.com/item",
  },
});

const kindRows = [
  kindRow(
    "github:repo:acme/gone",
    "Github",
    { _tag: "github", kind: "repository", archived: true },
    { goneAt: new Date("2026-09-10T00:00:00.000Z"), title: "Retired service" },
  ),
  kindRow("github:repo:acme/app", "Github", { _tag: "github", kind: "repository" }),
  kindRow("github:pr:acme/app#12", "Github", {
    _tag: "github",
    kind: "pull_request",
    merged: true,
  }),
  kindRow(
    "github:workflow:acme/app:ci.yml",
    "Github",
    { _tag: "github", kind: "workflow" },
    {
      state: "disabled_manually",
    },
  ),
  kindRow("github:run:acme/app:77", "Github", {
    _tag: "github",
    kind: "run",
    status: "completed",
    conclusion: "failure",
  }),
  kindRow("github:job:acme/app:77:5", "Github", {
    _tag: "github",
    kind: "job",
    status: "in_progress",
  }),
  kindRow(
    "linear:issue:REI-9",
    "Linear",
    { _tag: "linear", kind: "issue", stateType: "completed" },
    { state: "Done" },
  ),
  kindRow(
    "linear:project:proj-1",
    "Linear",
    { _tag: "linear", kind: "project" },
    {
      state: "Paused",
    },
  ),
  kindRow("linear:cycle:cycle-1", "Linear", {
    _tag: "linear",
    kind: "cycle",
    completedAt: "2026-01-05T00:00:00.000Z",
  }),
  kindRow("linear:comment:REI-9:comment-1", "Linear", { _tag: "linear", kind: "comment" }),
  kindRow("granola:note:note-1", "Granola", { _tag: "granola", folderIds: [] }),
  kindRow("github:pr:acme/app#99", "Github", {}, { title: "Never synced" }),
  kindRow(
    "github:issue:acme/app#7",
    "Github",
    { _tag: "github", kind: "issue", stateReason: "not_planned" },
    { state: "closed", title: "Retire the legacy importer" },
  ),
  kindRow(
    "github:issue:acme/app#8",
    "Github",
    { _tag: "github", kind: "issue" },
    { state: "open", title: "Login drops the password manager" },
  ),
  kindRow(
    "github:file:acme/app:src/lib/login.ts",
    "Github",
    { _tag: "github", kind: "file", path: "src/lib/login.ts", ref: "dev" },
    { title: "login.ts" },
  ),
  kindRow("reintersect:message:message-1", "Reintersect", {
    _tag: "reintersect",
    version: 1,
    kind: "message",
    messageId: "message-1",
  }),
  kindRow("reintersect:story:story-1", "Reintersect", {
    _tag: "reintersect",
    version: 3,
    kind: "story",
    storyId: "story-1",
  }),
  kindRow("reintersect:person:member-1", "Reintersect", {
    _tag: "reintersect",
    version: 3,
    kind: "person",
    memberId: "member-1",
  }),
  kindRow("reintersect:circle:eng", "Reintersect", {
    _tag: "reintersect",
    version: 3,
    kind: "circle",
    circleSlug: "eng",
  }),
];

const otherPost = (id: string, title: string, slug: string) => ({
  id,
  title: doc(title),
  team: { slug },
});

const sourcePost = otherPost(POST_ID, "Onboarding is broken", "design");

const linkRows = [
  {
    fromPostId: POST_ID,
    toPostId: "post-mentioned",
    kind: "mention",
    reason: null,
    score: null,
    fromPost: sourcePost,
    toPost: otherPost("post-mentioned", "Onboarding rewrite", "design"),
  },
  {
    fromPostId: "post-mentions-us",
    toPostId: POST_ID,
    kind: "mention",
    reason: null,
    score: null,
    fromPost: otherPost("post-mentions-us", "Support escalations", "support"),
    toPost: sourcePost,
  },
  {
    fromPostId: POST_ID,
    toPostId: "post-similar",
    kind: "similar",
    reason: "Shares the onboarding rollout.",
    score: 0.8,
    fromPost: sourcePost,
    toPost: otherPost("post-similar", "Rollout plan", "design"),
  },
  {
    fromPostId: POST_ID,
    toPostId: "post-mentioned",
    kind: "memory",
    reason: "Same rollout.",
    score: 0.95,
    fromPost: sourcePost,
    toPost: otherPost("post-mentioned", "Onboarding rewrite", "design"),
  },
];

interface FindManyArgs {
  readonly where: Record<string, unknown>;
  readonly take: number;
}

const makeLayer = () => {
  const resourceFindMany = vi.fn((_args: FindManyArgs) => Effect.succeed(resourceRows));
  const linkFindMany = vi.fn((_args: FindManyArgs) => Effect.succeed(linkRows));
  const layer = Layer.succeed(PrismaService, {
    postResource: { findMany: resourceFindMany },
    postLink: { findMany: linkFindMany },
  } as never);

  return { layer, linkFindMany, resourceFindMany };
};

describe("loadExecutionResources", () => {
  it.effect("reads only rows the member can see and never a dismissed binding", () => {
    const prisma = makeLayer();

    return loadExecutionResources({ postId: POST_ID, user: USER }).pipe(
      Effect.tap(() =>
        Effect.sync(() => {
          const [resourceArgs] = prisma.resourceFindMany.mock.calls[0] ?? [];
          const [linkArgs] = prisma.linkFindMany.mock.calls[0] ?? [];
          const linkArms = (linkArgs?.where.OR ?? []) as ReadonlyArray<Record<string, unknown>>;

          expect(resourceArgs?.where).toMatchObject({
            postId: POST_ID,
            dismissedAt: null,
            boundBy: { not: "dismissed" },
          });
          expect(resourceArgs?.where.post).toStrictEqual({
            team: {
              orgId: USER.orgId,
              teamMembers: {
                some: {
                  memberId: USER.memberId,
                  disabled: false,
                  member: {
                    id: USER.memberId,
                    organizationId: USER.orgId,
                    userId: USER.userId,
                    deactivated: false,
                  },
                },
              },
            },
          });
          expect(resourceArgs?.take).toBe(12);
          expect(linkArgs?.take).toBe(24);
          expect(linkArms).toHaveLength(2);
          for (const arm of linkArms) {
            expect(arm.fromPost).toStrictEqual(resourceArgs?.where.post);
            expect(arm.toPost).toStrictEqual(resourceArgs?.where.post);
          }
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("keeps a restricted record out unless the member's own resolve was granted", () => {
    const prisma = makeLayer();

    return loadExecutionResources({ postId: POST_ID, user: USER }).pipe(
      Effect.tap(() =>
        Effect.sync(() => {
          const [resourceArgs] = prisma.resourceFindMany.mock.calls[0] ?? [];

          expect(resourceArgs?.where.resource).toStrictEqual({
            OR: [
              { restricted: false },
              { memberAccess: { some: { memberId: USER.memberId, granted: true } } },
            ],
          });
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("orders explicit links first and keeps one entry per linked conversation", () => {
    const prisma = makeLayer();

    return loadExecutionResources({ postId: POST_ID, user: USER }).pipe(
      Effect.tap(({ linkedPosts, resources }) =>
        Effect.sync(() => {
          expect(resources.map(({ relationship }) => relationship)).toStrictEqual([
            "linked",
            "commented",
            "related",
          ]);
          expect(resources[0]).toStrictEqual({
            provider: "Linear",
            kind: "issue",
            title: "REI-42 Onboarding drop-off",
            state: "In Progress",
            status: "In Progress",
            gone: false,
            url: "https://linear.app/reintersect/issue/REI-42",
            author: "Fabia Costa",
            description: "Onboarding drops members on step three.",
            relationship: "linked",
            reason: null,
          });
          expect(resources[1]).toMatchObject({
            kind: "note",
            title: "Meeting on 2026-09-01",
            url: null,
            author: null,
            description: null,
            state: null,
            status: "Notes",
          });
          expect(resources[2]).toMatchObject({
            kind: "pull request",
            author: "brunostjohn",
            relationship: "related",
            reason: "Both change the onboarding flow.",
            status: "Open",
          });
          expect(linkedPosts.map(({ relationship }) => relationship)).toStrictEqual([
            "mentions",
            "mentioned in",
            "related",
          ]);
          expect(linkedPosts[0]?.permalink).toContain(
            conversationPath({ postId: "post-mentioned", teamSlug: "design" }),
          );
          expect(linkedPosts[2]).toMatchObject({
            title: "Rollout plan",
            reason: "Shares the onboarding rollout.",
          });
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });
});

describe("executionBriefContext", () => {
  it.effect("renders the ledger for an execute conversation", () => {
    const prisma = makeLayer();

    return executionBriefContext({
      initiatedFromPostId: POST_ID,
      purpose: "execute",
      user: USER,
    }).pipe(
      Effect.tap((section) =>
        Effect.sync(() => {
          expect(section.startsWith("\n\n## Execution brief")).toBe(true);
          expect(section).toContain("This one holds 3 connected items, 3 linked Conversations.");
          expect(section).toContain(
            '- issue "REI-42 Onboarding drop-off" (Linear, linked, In Progress, by Fabia Costa) https://linear.app/reintersect/issue/REI-42\n  Onboarding drops members on step three.',
          );
          expect(section).toContain(
            '- pull request "Rewrite onboarding" (Github, related, Both change the onboarding flow., Open, by brunostjohn) https://github.com/reintersect/app/pull/412',
          );
          expect(section).toContain('- note "Meeting on 2026-09-01" (Granola, commented, Notes)');
          expect(section).toContain("Granola notes, and Linear projects and cycles bound to it");
          expect(section).not.toContain("javascript:alert(1)");
          expect(section).toContain("- Onboarding rewrite (mentions) http");
          expect(section).toContain("- Support escalations (mentioned in) http");
          expect(section).toContain(
            "- Rollout plan (related, Shares the onboarding rollout.) http",
          );
          expect(section).toContain("Learn what they hold before you decide anything.");
          expect(section).toContain("Settle the task in one short paragraph before you act on it");
          expect(section).toContain("Ask only what the resources cannot answer.");
          expect(section.indexOf("(Linear, linked")).toBeLessThan(
            section.indexOf("(Github, related"),
          );
          expect(section).toContain("is gone: never open it or");
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("leaves an ordinary chat conversation without a section", () => {
    const prisma = makeLayer();

    return executionBriefContext({
      initiatedFromPostId: POST_ID,
      purpose: "chat",
      user: USER,
    }).pipe(
      Effect.tap((section) =>
        Effect.sync(() => {
          expect(section).toBe("");
          expect(prisma.resourceFindMany).not.toHaveBeenCalled();
          expect(prisma.linkFindMany).not.toHaveBeenCalled();
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("leaves an execute conversation with an empty ledger without a section", () => {
    const resourceFindMany = vi.fn(() => Effect.succeed([]));
    const linkFindMany = vi.fn(() => Effect.succeed([]));

    return executionBriefContext({
      initiatedFromPostId: POST_ID,
      purpose: "execute",
      user: USER,
    }).pipe(
      Effect.tap((section) => Effect.sync(() => expect(section).toBe(""))),
      Effect.provide(
        Layer.succeed(PrismaService, {
          postResource: { findMany: resourceFindMany },
          postLink: { findMany: linkFindMany },
        } as never),
      ),
    );
  });

  it.effect("degrades to no section when the ledger cannot be read", () => {
    const failing = Layer.succeed(PrismaService, {
      postResource: { findMany: () => Effect.die(new Error("unavailable")) },
      postLink: { findMany: () => Effect.succeed([]) },
    } as never);

    return executionBriefContext({
      initiatedFromPostId: POST_ID,
      purpose: "execute",
      user: USER,
    }).pipe(
      Effect.tap((section) => Effect.sync(() => expect(section).toBe(""))),
      Effect.provide(failing),
    );
  });
});

describe("connected item kinds", () => {
  const kindLayer = Layer.succeed(PrismaService, {
    postResource: { findMany: () => Effect.succeed(kindRows) },
    postLink: { findMany: () => Effect.succeed([]) },
  } as never);

  it.effect("names every ref kind and reads the status off the synced record", () =>
    loadExecutionResources({ postId: POST_ID, user: USER }).pipe(
      Effect.tap(({ resources }) =>
        Effect.sync(() => {
          expect(resources.map(({ kind, status }) => [kind, status])).toStrictEqual([
            ["repository", "Active"],
            ["pull request", "Merged"],
            ["workflow", "Disabled"],
            ["run", "Failed"],
            ["job", "In progress"],
            ["issue", "Done"],
            ["project", "Paused"],
            ["cycle", "Completed"],
            ["comment", "Comment"],
            ["note", "Notes"],
            ["pull request", null],
            ["issue", "Closed (not planned)"],
            ["issue", "Open"],
            ["file", "src/lib/login.ts @ dev"],
            ["message", "Message"],
            ["story", "Story"],
            ["person", "Person"],
            ["circle", "Circle"],
            ["repository", "Archived"],
          ]);
          expect(resources.filter(({ gone }) => gone)).toHaveLength(1);
          expect(resources.at(-1)).toMatchObject({ gone: true, title: "Retired service" });
        }),
      ),
      Effect.provide(kindLayer),
    ),
  );

  it.effect("marks the removed record and leaves a never synced one without a status", () =>
    executionBriefContext({ initiatedFromPostId: POST_ID, purpose: "execute", user: USER }).pipe(
      Effect.tap((section) =>
        Effect.sync(() => {
          expect(section).toContain(
            '- repository "Retired service" (Github, linked, Archived, removed at the provider) https://example.com/item',
          );
          expect(section).toContain(
            '- pull request "Never synced" (Github, linked) https://example.com/item',
          );
          expect(section).toContain(
            '- issue "Retire the legacy importer" (Github, linked, Closed (not planned)) https://example.com/item',
          );
          expect(section).toContain(
            '- file "login.ts" (Github, linked, src/lib/login.ts @ dev) https://example.com/item',
          );
        }),
      ),
      Effect.provide(kindLayer),
    ),
  );
});
