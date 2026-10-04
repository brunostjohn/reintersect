import { cleanup, render } from "@testing-library/svelte";
import { type Context, Effect } from "effect";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ReintersectJoinPage from "./+page.svelte";

interface QueryOptions {
  readonly queryKey: readonly unknown[];
  readonly queryFn?: () => Effect.Effect<unknown, unknown, unknown>;
}

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  replaceState: vi.fn(),
  page: { url: new URL("https://app.test/"), state: {} },
  invite: undefined as unknown,
  joinPageInvite: undefined as unknown,
}));

vi.mock("@tanstack/svelte-query", async () => {
  const client = {
    ConnectInvite: { getConnectInvite: () => Effect.succeed(mocks.invite) },
  };
  const { APIClient } = (await import("$lib/effect")) as unknown as {
    readonly APIClient: Context.Tag<unknown, typeof client>;
  };

  return {
    createQuery: (options: () => QueryOptions) => {
      const { queryKey, queryFn } = options();

      if (queryKey[0] !== "connectInvite" || queryFn === undefined) {
        return { data: null, isError: false };
      }

      return {
        data:
          mocks.invite === undefined
            ? undefined
            : Effect.runSync(
                queryFn().pipe(Effect.provideService(APIClient, client)) as Effect.Effect<unknown>,
              ),
        error: null,
        isError: false,
        refetch: vi.fn(),
      };
    },
    createMutation: () => ({ isError: false, isPending: false, isSuccess: false, mutate: vi.fn() }),
  };
});
vi.mock("@reintersect/connect-svelte/components/JoinPage", () => ({
  default: (_anchor: ChildNode, props: { invite: unknown }) => {
    mocks.joinPageInvite = props.invite;
  },
}));
vi.mock("@reintersect/connect-svelte/components/JoinInvalid", () => ({ default: () => undefined }));
vi.mock("$lib/components/connect/join/ReintersectJoin.svelte", () => ({
  default: () => undefined,
}));
vi.mock("$lib/components/connect/connectRpc", () => ({ ConnectRPCClient: { Default: {} } }));
vi.mock("$lib/effect", async () => {
  const { Context } = await import("effect");

  return {
    APIClient: Context.GenericTag<unknown>("APIClient"),
    eq: { queryOptions: <T>(options: T) => options, mutationOptions: <T>(options: T) => options },
  };
});
vi.mock("$lib/constants", () => ({
  API_URL: "https://api.reintersect.test",
  SHARE_URL: "https://share.reintersect.test",
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("$lib/hooks", () => ({ useTitle: vi.fn() }));
vi.mock("$app/navigation", () => ({ goto: vi.fn(), replaceState: mocks.replaceState }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$app/state", () => ({ page: mocks.page }));

const TOKEN = "invite_1";

const OPEN_INVITE = {
  _tag: "open",
  connectionId: "connection-1",
  hostOrganizationId: "org-1",
  hostWorkspaceName: "Northwind",
  hostWorkspaceLogoUrl: null,
  invitedBy: { id: "member-1", name: "Mara Quinn", avatarUrl: "/connect/avatar/member-1/key-1" },
  circleName: "Launch partners",
  circleEmoji: null,
  expiresAt: "2026-10-14T12:00:00.000Z",
  paths: ["slack", "reintersect"],
};

const renderPage = (fromLanding: boolean) =>
  render(ReintersectJoinPage, {
    props: { params: { token: TOKEN }, data: { token: TOKEN, fromLanding } },
  });

beforeEach(() => {
  mocks.page.url = new URL(`https://app.test/connect/join/${TOKEN}/reintersect?from=landing`);
  mocks.invite = OPEN_INVITE;
  mocks.joinPageInvite = undefined;
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("the Reintersect join page", () => {
  it("records the Reintersect path once for an arrival from the landing and drops the marker", async () => {
    renderPage(true);

    await vi.waitFor(() => expect(mocks.capture).toHaveBeenCalledOnce());

    expect(mocks.capture).toHaveBeenCalledWith("connect_join_path_chosen", {
      target_connection_id: "connection-1",
      path: "reintersect",
    });
    expect(mocks.replaceState).toHaveBeenCalledOnce();
    expect(String(mocks.replaceState.mock.calls[0]?.[0])).toBe(
      `https://app.test/connect/join/${TOKEN}/reintersect`,
    );
  });

  it("records nothing when the page is reached without the landing marker", () => {
    mocks.page.url = new URL(`https://app.test/connect/join/${TOKEN}/reintersect`);

    renderPage(false);
    flushSync();

    expect(mocks.joinPageInvite).toBeDefined();
    expect(mocks.capture).not.toHaveBeenCalled();
    expect(mocks.replaceState).not.toHaveBeenCalled();
  });

  it("waits for the invite before recording the arrival", () => {
    mocks.invite = undefined;

    renderPage(true);
    flushSync();

    expect(mocks.capture).not.toHaveBeenCalled();
    expect(mocks.replaceState).not.toHaveBeenCalled();
  });

  it("resolves the inviter's avatar against the API origin", async () => {
    renderPage(false);

    await vi.waitFor(() =>
      expect(mocks.joinPageInvite).toMatchObject({
        invitedBy: {
          id: "member-1",
          avatarUrl: "https://api.reintersect.test/connect/avatar/member-1/key-1",
        },
      }),
    );
  });
});
