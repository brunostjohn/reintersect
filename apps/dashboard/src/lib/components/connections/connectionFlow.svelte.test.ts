import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectionFlow } from "./connectionFlow.svelte";

const mocks = vi.hoisted(() => ({ begin: vi.fn(), navigate: vi.fn() }));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-1" }),
}));
vi.mock("$lib/components/ui/settings/settingsNavigation", () => ({
  gotoWithinSettings: mocks.navigate,
}));
vi.mock("$lib/effect", () => ({
  eq: { mutationOptions: (options: unknown) => options },
  ConnectionsRPCClient: {},
}));
vi.mock("@tanstack/svelte-query", () => ({
  createMutation: () => ({ mutateAsync: mocks.begin }),
  createQuery: () => ({ data: undefined }),
}));

const mount = () => {
  const holder: { flow?: ConnectionFlow } = {};
  const onSettled = vi.fn();
  const cleanup = $effect.root(() => {
    holder.flow = new ConnectionFlow({ onSettled });
  });

  flushSync();
  if (!holder.flow) throw new Error("Expected connection flow");

  return { flow: holder.flow, cleanup, onSettled };
};

beforeEach(() => vi.clearAllMocks());

describe("workspace connection handoff", () => {
  it.each(["linear", "github", "granola"])(
    "opens %s integration setup without failing or completing the agent request",
    async (slug) => {
      const { flow, cleanup, onSettled } = mount();

      try {
        expect(await flow.begin(slug, "workspace")).toEqual({
          ok: true,
          handedOffToProvider: true,
        });
        expect(mocks.navigate).toHaveBeenCalledExactlyOnceWith(
          `/settings/workspace/integrations/${slug}`,
        );
        expect(mocks.begin).not.toHaveBeenCalled();
        expect(onSettled).not.toHaveBeenCalled();
        expect(flow.isStarting).toBe(false);
      } finally {
        cleanup();
      }
    },
  );

  it.each([
    { slug: "linear", scope: "member" as const },
    { slug: "slack", scope: "workspace" as const },
  ])("keeps $scope $slug on the connection RPC", async ({ slug, scope }) => {
    const { flow, cleanup } = mount();
    mocks.begin.mockResolvedValue({
      connectedAccountId: "account-1",
      redirectUrl: null,
      ownedProvider: null,
    });

    try {
      expect(await flow.begin(slug, scope)).toEqual({ ok: true, connectedAccountId: "account-1" });
      expect(mocks.begin).toHaveBeenCalledExactlyOnceWith({ toolkitSlug: slug, scope });
      expect(mocks.navigate).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  });
});
