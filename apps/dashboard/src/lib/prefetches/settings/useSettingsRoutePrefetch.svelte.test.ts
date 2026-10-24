import { NOTEPAD_PAGE_SIZE } from "@reintersect/effect/schema";
import {
  CIRCLE_MEMBERS_PAGE_SIZE,
  CUSTOM_EMOJI_PAGE_SIZE,
  getCircleMembersCountQuery,
  getCircleMembersPageQuery,
  getCustomEmojiPageQuery,
  getMyPublicLinksPageQuery,
  getWorkspaceInvitesPageQuery,
  getWorkspaceMembersCountQuery,
  getWorkspaceMembersPageQuery,
  getWorkspaceNotesPageQuery,
  getWorkspacePublicLinksPageQuery,
  PUBLIC_LINKS_PAGE_SIZE,
  queries,
  WORKSPACE_INVITES_PAGE_SIZE,
  WORKSPACE_MEMBERS_PAGE_SIZE,
} from "@reintersect/zero";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { useSettingsRoutePrefetch } from "./useSettingsRoutePrefetch.svelte";

interface NamedQuery {
  query: { queryName: string };
  args: unknown;
}

const mocks = vi.hoisted(() => ({
  prefetches: [] as Array<() => { queries: unknown; ttl?: unknown }>,
  reads: [] as Array<() => unknown>,
  views: new Map<string, unknown>(),
  admin: true,
  flags: true,
  chatFlag: true as boolean | undefined,
}));

vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: (getOptions: () => { queries: unknown; ttl?: unknown }) => {
    mocks.prefetches.push(getOptions);
    return {};
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (getQuery: () => unknown) => {
    mocks.reads.push(getQuery);

    return {
      get current() {
        const query = getQuery() as NamedQuery | undefined;

        return query === undefined ? undefined : mocks.views.get(query.query.queryName);
      },
    };
  },
}));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-1", orgId: "org-1", userId: "user-1" }),
}));

vi.mock("$lib/hooks/useOrgPermissions.svelte", () => ({
  useOrgPermissions: () => ({ hasRole: () => mocks.admin }),
}));

vi.mock("$lib/hooks/useFeatureFlag.svelte", () => ({
  useFeatureFlag: () => ({
    get flagValue() {
      return mocks.flags;
    },
  }),
}));

vi.mock("$lib/hooks/useCircleChatFlag.svelte", () => ({
  useCircleChatFlag: () => ({
    get flagValue() {
      return mocks.chatFlag;
    },
  }),
}));

const team = (overrides: Record<string, unknown> = {}) => ({
  id: "team-1",
  slug: "design",
  kind: "chat",
  external: false,
  joinPolicy: "invite",
  connectPeer: null,
  ...overrides,
});

const identity = (query: unknown) => {
  const { query: named, args } = query as NamedQuery;

  return `${named.queryName}:${JSON.stringify(args)}`;
};

const warmed = () =>
  mocks.prefetches.flatMap((getOptions) => {
    const { queries: query } = getOptions();

    return query === undefined ? [] : [identity(query)];
  });

const subscribed = () =>
  mocks.reads.flatMap((getQuery) => {
    const query = getQuery();

    return query === undefined ? [] : [identity(query)];
  });

const expectWarmed = (expected: ReadonlyArray<unknown>) => {
  expect(warmed().toSorted()).toEqual(expected.map(identity).toSorted());
};

const warm = (href: string | null) => {
  useSettingsRoutePrefetch(() => ({ href }));
};

const circleEntry = queries.circles.findBySlug({ teamSlug: "design" });
const circleMember = queries.circles.meMember({ teamSlug: "design" });
const circleConnection = queries.connect.forCircle({ teamId: "team-1" });

beforeEach(() => {
  mocks.prefetches.length = 0;
  mocks.reads.length = 0;
  mocks.admin = true;
  mocks.flags = true;
  mocks.chatFlag = true;
  mocks.views.clear();
  mocks.views.set("circles.findBySlug", team());
  mocks.views.set("circles.meMember", { role: "owner", teamId: "team-1" });
  mocks.views.set("circleChat.membership", { team: team() });
  mocks.views.set("orgs.current", { publicLinksEnabled: true });
});

describe("without intent", () => {
  test.each([
    null,
    "/settings/notifications",
    "/settings/preferences",
    "/settings/mcp",
    "/settings/agents/notepad",
    "/passport?from=settings",
  ])("warms nothing for %s", (href) => {
    warm(href);

    expect(warmed()).toEqual([]);
    expect(subscribed()).toEqual([]);
  });

  test("retains warmed rows for the intent TTL", () => {
    warm("/settings/workspace/integrations");

    const ttls = mocks.prefetches.map((getOptions) => getOptions().ttl);
    expect(new Set(ttls)).toEqual(new Set(["2m"]));
  });
});

describe("pages every member can open", () => {
  test("/settings warms the shell's navigation reads and the desktop profile", () => {
    warm("/settings");

    expectWarmed([
      queries.orgs.current(),
      queries.memberProfile.byMember({ memberId: "member-1" }),
      queries.people.meMember(),
      queries.circles.myCircles(),
      queries.connect.mine(),
      queries.orgs.pendingInvitations({ search: undefined }),
    ]);
  });

  test("/settings leaves pending invitations to admins", () => {
    mocks.admin = false;
    warm("/settings");

    expect(warmed()).not.toContain(
      identity(queries.orgs.pendingInvitations({ search: undefined })),
    );
  });

  test.each([
    [
      "/settings/profile",
      [queries.orgs.current(), queries.memberProfile.byMember({ memberId: "member-1" })],
    ],
    [
      "/settings/agents",
      [
        queries.ai.modelProviders({}),
        queries.ai.limitSchedule({}),
        queries.people.myCircleAgentModel(),
        queries.orgs.circleAgentModels(),
        queries.modelPool.status(),
      ],
    ],
    ["/settings/agents/env-vars", [queries.agentEnvironmentVariables.personal({})]],
    [
      "/settings/agents/memory",
      [
        queries.memories.profile({ scopeKind: "member" }),
        queries.memories.profile({ scopeKind: "workspace" }),
        queries.memories.codingSessions({}),
      ],
    ],
    [
      "/settings/public-links",
      [
        queries.orgs.current(),
        getMyPublicLinksPageQuery({ dir: "backward", limit: PUBLIC_LINKS_PAGE_SIZE, start: null }),
      ],
    ],
    ["/settings/developer/api-keys", [queries.developer.apiKeys({})]],
    [
      "/settings/workspace/emoji",
      [
        getCustomEmojiPageQuery({
          teamId: null,
          dir: "forward",
          limit: CUSTOM_EMOJI_PAGE_SIZE,
          start: null,
        }),
      ],
    ],
    ["/settings/workspace/calls", [queries.orgs.current()]],
    ["/settings/workspace/referrals", [queries.orgs.workspaceReferralCode()]],
  ])("%s warms its first paint", (href, expected) => {
    warm(href);

    expectWarmed(expected);
  });

  test("/settings/agents skips the circle agent model reads while that flag is off", () => {
    mocks.flags = false;
    warm("/settings/agents");

    expectWarmed([queries.ai.modelProviders({}), queries.ai.limitSchedule({})]);
  });
});

describe("admin pages", () => {
  const memberCounts = [
    getWorkspaceMembersCountQuery(),
    getWorkspaceMembersCountQuery("admins"),
    getWorkspaceMembersCountQuery("members"),
  ];

  test.each([
    ["/settings/workspace", [queries.orgs.thisOrg()]],
    ["/settings/workspace/billing", [queries.orgs.subscriptions()]],
    [
      "/settings/workspace/integrations",
      [
        queries.integrations.workspaceIntegrations({}),
        queries.integrations.workspaceLinks({}),
        queries.integrations.workspaceConnectorImports({}),
        queries.integrations.providerCircleLinks({ provider: "Github" }),
        queries.integrations.providerCircleLinks({ provider: "Linear" }),
        queries.integrations.providerCircleLinks({ provider: "Granola" }),
      ],
    ],
    [
      "/settings/workspace/public-links",
      [
        getWorkspacePublicLinksPageQuery({
          dir: "backward",
          limit: PUBLIC_LINKS_PAGE_SIZE,
          start: null,
        }),
      ],
    ],
    [
      "/settings/workspace/imports",
      [queries.chatImports.latest({}), queries.chatImports.history({})],
    ],
    [
      "/settings/workspace/agents",
      [
        queries.orgs.agentChatAutoShare(),
        queries.orgs.agentChatAutoShareCircles(),
        queries.orgs.circleAgentModels(),
        getWorkspaceNotesPageQuery({ dir: "backward", limit: NOTEPAD_PAGE_SIZE, start: null }),
      ],
    ],
    ["/settings/workspace/agents/env-vars", [queries.agentEnvironmentVariables.workspace({})]],
    ["/settings/workspace/agents/memory", [queries.memories.profile({ scopeKind: "workspace" })]],
    [
      "/settings/workspace/agents/repositories",
      [
        queries.integrations.workspaceLinks({}),
        queries.integrations.providerCircleLinks({ provider: "Github" }),
      ],
    ],
    [
      "/settings/workspace/members",
      [
        ...memberCounts,
        getWorkspaceMembersPageQuery({
          search: undefined,
          role: undefined,
          excludeSelf: true,
          dir: "backward",
          limit: WORKSPACE_MEMBERS_PAGE_SIZE,
          start: null,
        }),
      ],
    ],
    [
      "/settings/workspace/members?filter=pending",
      [
        ...memberCounts,
        getWorkspaceInvitesPageQuery({
          search: undefined,
          dir: "backward",
          limit: WORKSPACE_INVITES_PAGE_SIZE,
          start: null,
        }),
      ],
    ],
  ])("%s warms its first paint", (href, expected) => {
    warm(href);

    expectWarmed(expected);
  });

  test("/settings/workspace/agents warms nothing while its flags are off", () => {
    mocks.flags = false;
    warm("/settings/workspace/agents");

    expectWarmed([]);
  });

  test("the workspace pages subscribe to the org row they gate on", () => {
    warm("/settings/workspace/public-links");

    expect(subscribed()).toContain(identity(queries.orgs.current()));
  });

  test("workspace public links stay cold while the workspace has them switched off", () => {
    mocks.views.set("orgs.current", { publicLinksEnabled: false });
    warm("/settings/workspace/public-links");

    expect(warmed()).toEqual([]);
  });

  test("members who are not admins warm none of the admin pages", () => {
    mocks.admin = false;
    warm("/settings/workspace/members");

    expect(warmed()).toEqual([]);
  });
});

describe("circle settings", () => {
  const layoutReads = [identity(circleEntry), identity(circleMember)];

  test("the overview warms the layout, the roster count, webhooks and status proposals", () => {
    warm("/settings/circle/design");

    expectWarmed([
      getCircleMembersPageQuery({
        circleSlug: "design",
        excludeSelf: true,
        dir: "backward",
        limit: CIRCLE_MEMBERS_PAGE_SIZE,
        start: null,
      }),
      queries.appStreams.forCircle({ teamId: "team-1" }),
      queries.circleChat.statuses({ teamId: "team-1" }),
    ]);
    expect(subscribed().toSorted()).toEqual(
      [...layoutReads, identity(queries.circleChat.membership({ teamId: "team-1" }))].toSorted(),
    );
  });

  test("the overview reads the connection only for an external circle", () => {
    mocks.views.set("circles.findBySlug", team({ external: true }));
    warm("/settings/circle/design");

    expect(warmed()).toContain(identity(circleConnection));
  });

  test("the overview skips status proposals for members who can't manage", () => {
    mocks.views.set("circles.meMember", { role: "member", teamId: "team-1" });
    warm("/settings/circle/design");

    expect(warmed()).not.toContain(identity(queries.circleChat.statuses({ teamId: "team-1" })));
  });

  test("the overview skips status proposals for a posts circle", () => {
    mocks.views.set("circleChat.membership", { team: team({ kind: "posts" }) });
    warm("/settings/circle/design");

    expect(warmed()).not.toContain(identity(queries.circleChat.statuses({ teamId: "team-1" })));
  });

  test("the overview skips chat reads while circle chat is off", () => {
    mocks.chatFlag = false;
    warm("/settings/circle/design");

    expect(subscribed()).not.toContain(
      identity(queries.circleChat.membership({ teamId: "team-1" })),
    );
    expect(warmed()).not.toContain(identity(queries.circleChat.statuses({ teamId: "team-1" })));
  });

  test("an unresolved circle warms only its slug-keyed reads", () => {
    mocks.views.delete("circles.findBySlug");
    warm("/settings/circle/design");

    expectWarmed([
      getCircleMembersPageQuery({
        circleSlug: "design",
        excludeSelf: true,
        dir: "backward",
        limit: CIRCLE_MEMBERS_PAGE_SIZE,
        start: null,
      }),
    ]);
    expect(subscribed().toSorted()).toEqual(layoutReads.toSorted());
  });

  test.each([
    [
      "general",
      [queries.modelPool.status(), queries.circleAgentNotepad.circleNotes({ teamId: "team-1" })],
    ],
    ["access", [queries.circles.thisCircle({ circleSlug: "design" })]],
    [
      "members",
      [
        getCircleMembersCountQuery({ circleSlug: "design" }),
        getCircleMembersCountQuery({ circleSlug: "design", role: "admins" }),
        getCircleMembersCountQuery({ circleSlug: "design", role: "members" }),
        getCircleMembersPageQuery({
          circleSlug: "design",
          search: undefined,
          role: undefined,
          excludeSelf: true,
          dir: "backward",
          limit: CIRCLE_MEMBERS_PAGE_SIZE,
          start: null,
        }),
      ],
    ],
    [
      "emoji",
      [
        queries.circles.thisCircle({ circleSlug: "design" }),
        getCustomEmojiPageQuery({
          teamId: "team-1",
          dir: "forward",
          limit: CUSTOM_EMOJI_PAGE_SIZE,
          start: null,
        }),
      ],
    ],
    ["notifications", [queries.appStreams.forCircle({ teamId: "team-1" })]],
    ["statuses", [queries.circleChat.statuses({ teamId: "team-1" })]],
    ["webhooks", [queries.appStreams.forCircle({ teamId: "team-1" })]],
    ["memory", [queries.memories.profile({ scopeKind: "circle", teamId: "team-1" })]],
    [
      "integrations",
      [
        queries.integrations.workspaceIntegrations({}),
        queries.integrations.circleLinks({ teamId: "team-1" }),
      ],
    ],
    ["connections", [queries.circles.thisCircle({ circleSlug: "design" })]],
  ])("the %s tab warms the layout, the page shell and its own reads", (tab, expected) => {
    warm(`/settings/circle/design/${tab}`);

    expectWarmed([circleConnection, ...expected]);
    expect(subscribed()).toEqual(expect.arrayContaining(layoutReads));
  });

  test("the general tab skips the pool status and notes while the circle agent flag is off", () => {
    mocks.flags = false;
    warm("/settings/circle/design/general");

    expectWarmed([circleConnection]);
  });

  test("the access tab of an everyone circle skips the visibility picker's read", () => {
    mocks.views.set("circles.findBySlug", team({ joinPolicy: "everyone" }));
    warm("/settings/circle/design/access");

    expectWarmed([circleConnection]);
  });
});
