import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PostResourcesTest from "./PostResources.test.svelte";

interface MutationDefinition {
  readonly mutator: string;
  readonly onServerFailure?: (failure: unknown, args: { externalRef: string }) => void;
}

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  mutate: vi.fn(),
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
  definitions: [] as MutationDefinition[],
  resources: [] as unknown[],
  mentions: [] as unknown[],
  mentionedIn: [] as unknown[],
  post: undefined as Record<string, unknown> | undefined,
  circles: [] as unknown[],
  orgRole: "member",
  viewerMemberId: "member-viewer",
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("svelte-sonner", () => ({ toast: mocks.toast }));
vi.mock("@paralleldrive/cuid2", () => ({ createId: () => "generated-resource-id" }));
vi.mock("@reintersect/zero", () => ({
  queries: {
    posts: { thisPost: () => ({ kind: "thisPost" }) },
    circles: { myCircles: () => ({ kind: "myCircles" }) },
  },
  mutators: {
    post: {
      dismissResource: "post.dismissResource",
      restoreResource: "post.restoreResource",
      dismissLink: "post.dismissLink",
    },
  },
}));
vi.mock("$lib/hooks", () => ({
  useMemoryExtrasFeature: () => ({ current: true }),
  useOrgPermissions: () => ({
    hasRole: (roles: readonly string[]) => roles.includes(mocks.orgRole),
  }),
}));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: mocks.viewerMemberId }),
}));
vi.mock("$lib/prefetches/usePostPrefetch.svelte", () => ({
  usePostPrefetchIntent: () => ({ intent: () => undefined }),
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (getQuery: () => { kind: string }) => {
    const { kind } = getQuery();

    return {
      loading: false,
      get current() {
        if (kind === "myCircles") return mocks.circles;
        if (kind !== "thisPost" || mocks.post === undefined) return undefined;

        return {
          ...mocks.post,
          resources: mocks.resources,
          mentions: mocks.mentions,
          mentionedIn: mocks.mentionedIn,
        };
      },
    };
  },
  useZeroMutation: (definition: () => MutationDefinition) => {
    const config = definition();
    mocks.definitions.push(config);

    return {
      isPending: false,
      isPendingFor: () => false,
      mutate: (args: unknown) => {
        mocks.mutate(config.mutator, args);

        return Promise.resolve();
      },
    };
  },
}));

const RELATED = {
  id: "post-resource-related",
  organizationId: "organization-1",
  postId: "post-1",
  provider: "Linear" as const,
  externalRef: "linear:issue:PLT-418",
  boundBy: "related",
  score: 0.6,
  reason: "Names the replica reset this conversation asks about",
  dismissedAt: null,
  dismissedById: null,
  createdAt: 0,
  updatedAt: 0,
  resource: {
    id: "connector-resource-related",
    organizationId: "organization-1",
    provider: "Linear" as const,
    externalRef: "linear:issue:PLT-418",
    url: "https://linear.app/reintersect/issue/PLT-418",
    title: "Write the manual replica reset runbook",
    description: "",
    state: "In Progress",
    authorLogin: null,
    authorName: null,
    authorAvatarUrl: null,
    externalCreatedAt: null,
    externalUpdatedAt: null,
    details: { _tag: "linear" },
    syncedAt: 0,
    createdAt: 0,
    updatedAt: 0,
  },
};

const LINKED = {
  id: "post-resource-1",
  organizationId: "organization-1",
  postId: "post-1",
  provider: "Github" as const,
  externalRef: "github:pr:reintersect/dashboard#1612",
  boundBy: "post",
  score: null,
  reason: null,
  dismissedAt: null,
  dismissedById: null,
  createdAt: 0,
  updatedAt: 0,
  resource: {
    id: "connector-resource-1",
    organizationId: "organization-1",
    provider: "Github" as const,
    externalRef: "github:pr:reintersect/dashboard#1612",
    url: "https://github.com/reintersect/dashboard/pull/1612",
    title: "Keep the replica lag alarm under two minutes",
    description: "",
    state: "open",
    authorLogin: null,
    authorName: null,
    authorAvatarUrl: null,
    externalCreatedAt: null,
    externalUpdatedAt: null,
    details: { _tag: "github" },
    syncedAt: 0,
    createdAt: 0,
    updatedAt: 0,
  },
};

const farPost = (id: string, title: string) => ({
  id,
  title: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: title }] }],
  },
  team: { emoji: "🛠️", name: "Platform", slug: "platform" },
});

const MENTIONS_LINK = {
  id: "link-mentions",
  fromPostId: "post-1",
  toPostId: "post-runbook",
  kind: "mention" as const,
  reason: null,
  score: null,
  toPost: farPost("post-runbook", "Write the manual replica reset runbook"),
};

const SIMILAR_LINK = {
  id: "link-similar",
  fromPostId: "post-dunning",
  toPostId: "post-1",
  kind: "similar" as const,
  reason: "Invoice dunning after the Klipy migration",
  score: 0.4,
  fromPost: farPost("post-dunning", "Duplicate invoices after the Klipy migration"),
};

const renderResources = async (postId = "post-1") => {
  render(PostResourcesTest, { postId });
  await tick();
};

const unlink = async (title: string) => {
  await fireEvent.click(screen.getByRole("button", { name: `${title} actions` }));
  await fireEvent.click(await screen.findByRole("menuitem", { name: "Unlink" }));
  await tick();
};

const rowFor = (title: string) => screen.queryByRole("link", { name: new RegExp(title, "u") });

beforeEach(() => {
  mocks.definitions = [];
  mocks.resources = [];
  mocks.mentions = [];
  mocks.mentionedIn = [];
  mocks.circles = [];
  mocks.orgRole = "member";
  mocks.viewerMemberId = "member-viewer";
  mocks.post = { id: "post-1", teamId: "circle-1", authorId: "member-viewer" };
});

afterEach(cleanup);

describe("PostResources", () => {
  it("lets the author unlink a related row and put it back", async () => {
    mocks.resources = [RELATED];
    await renderResources();

    await unlink(RELATED.resource.title);

    expect(mocks.mutate).toHaveBeenCalledWith("post.dismissResource", {
      id: "generated-resource-id",
      postId: "post-1",
      provider: "Linear",
      externalRef: RELATED.externalRef,
      url: RELATED.resource.url,
      title: RELATED.resource.title,
    });
    expect(rowFor(RELATED.resource.title)).toBeNull();

    const [message, options] = mocks.toast.mock.calls[0] as [
      string,
      { action: { label: string; onClick: () => void } },
    ];

    expect(message).toBe("Removed from this conversation");
    expect(options.action.label).toBe("Undo");

    options.action.onClick();
    await tick();

    expect(mocks.mutate).toHaveBeenCalledWith("post.restoreResource", {
      postId: "post-1",
      provider: "Linear",
      externalRef: RELATED.externalRef,
    });
    expect(rowFor(RELATED.resource.title)).not.toBeNull();
  });

  it("brings a related row back when the server rejects the dismissal", async () => {
    mocks.resources = [RELATED];
    await renderResources();

    await unlink(RELATED.resource.title);
    expect(rowFor(RELATED.resource.title)).toBeNull();

    const [dismiss] = mocks.definitions;
    dismiss?.onServerFailure?.({ phase: "server" }, { externalRef: RELATED.externalRef });
    await tick();

    expect(rowFor(RELATED.resource.title)).not.toBeNull();
  });

  it("shows a stored related row beside the linked ones", async () => {
    mocks.resources = [LINKED, RELATED];
    await renderResources();

    expect(rowFor(LINKED.resource.title)).not.toBeNull();
    expect(rowFor(RELATED.resource.title)).not.toBeNull();
    expect(screen.getAllByText("Related")).toHaveLength(1);
  });

  it("sends the fields of the linked row's record to the dismissal", async () => {
    mocks.resources = [LINKED];
    await renderResources();

    await unlink(LINKED.resource.title);

    expect(mocks.mutate).toHaveBeenCalledWith("post.dismissResource", {
      id: "generated-resource-id",
      postId: "post-1",
      provider: "Github",
      externalRef: LINKED.externalRef,
      url: LINKED.resource.url,
      title: LINKED.resource.title,
    });
  });

  it("lets a circle admin who did not write the conversation unlink", async () => {
    mocks.post = { id: "post-1", teamId: "circle-1", authorId: "member-someone-else" };
    mocks.circles = [{ teamId: "circle-1", role: "admin" }];
    mocks.resources = [RELATED];
    await renderResources();

    await fireEvent.click(
      screen.getByRole("button", { name: `${RELATED.resource.title} actions` }),
    );

    expect(await screen.findByRole("menuitem", { name: "Unlink" })).toBeTruthy();
  });

  it("lets a workspace owner who is not in the circle unlink", async () => {
    mocks.post = { id: "post-1", teamId: "circle-1", authorId: "member-someone-else" };
    mocks.orgRole = "owner";
    mocks.resources = [RELATED];
    await renderResources();

    await fireEvent.click(
      screen.getByRole("button", { name: `${RELATED.resource.title} actions` }),
    );

    expect(await screen.findByRole("menuitem", { name: "Unlink" })).toBeTruthy();
  });

  it("reads the linked conversations off the same conversation row", async () => {
    mocks.mentions = [MENTIONS_LINK];
    mocks.mentionedIn = [SIMILAR_LINK];
    await renderResources();

    expect(rowFor("Write the manual replica reset runbook")).not.toBeNull();
    expect(rowFor("Duplicate invoices after the Klipy migration")).not.toBeNull();
    expect(screen.getByText("Mentions")).toBeTruthy();
    expect(screen.getByText("Related")).toBeTruthy();
  });

  it("unlinks a conversation with the two ends the link carries", async () => {
    mocks.mentions = [MENTIONS_LINK];
    await renderResources();

    await unlink("Write the manual replica reset runbook");

    expect(mocks.mutate).toHaveBeenCalledWith("post.dismissLink", {
      fromPostId: "post-1",
      toPostId: "post-runbook",
      kind: "mention",
    });
  });

  it("keeps Unlink away from a plain member of another circle", async () => {
    mocks.post = { id: "post-1", teamId: "circle-1", authorId: "member-someone-else" };
    mocks.circles = [{ teamId: "circle-1", role: "member" }];
    mocks.resources = [RELATED];
    await renderResources();

    await fireEvent.click(
      screen.getByRole("button", { name: `${RELATED.resource.title} actions` }),
    );

    const menu = await screen.findByRole("menu");

    expect(menu.textContent).toContain("Copy link");
    expect(menu.textContent).not.toContain("Unlink");
  });
});
