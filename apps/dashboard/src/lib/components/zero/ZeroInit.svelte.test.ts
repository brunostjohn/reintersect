import type { Zero, ZeroOptions } from "@reintersect/database/zero";
import { cleanup, render } from "@testing-library/svelte";
import { createRawSnippet, flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ZeroInit from "$lib/components/zero/ZeroInit.svelte";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  clients: [] as Zero[],
}));

vi.mock("@reintersect/database/zero", async (importOriginal) => {
  const original = await importOriginal<typeof import("@reintersect/database/zero")>();

  return {
    ...original,
    Zero: class TrackedZero extends original.Zero {
      constructor(options: ZeroOptions) {
        super(options);
        mocks.clients.push(this);
      }
    },
  };
});

vi.mock("@reintersect/zero", async () => {
  const { createSchema, string, table } = await import("@reintersect/database/zero");

  return {
    mutators: {},
    schema: createSchema({ tables: [table("team").columns({ id: string() }).primaryKey("id")] }),
  };
});

vi.mock("$lib/components/zero", async () => {
  const { ZeroProvider } = await import("@reintersect/zero-svelte");
  return { ZeroProvider };
});
vi.mock("$lib/components/authGuard/context", () => ({ useAuthContext: mocks.auth }));
vi.mock("$lib/backendClient", () => ({ reportZeroMutationError: vi.fn() }));
vi.mock("$lib/constants", () => ({ ZERO_URL: undefined }));
vi.mock("$lib/product", () => ({
  getProduct: () => "web",
  productHeaders: () => ({ "x-reintersect-product": "web" }),
}));
vi.mock("$lib/traceparent", () => ({ zeroTraceparent: vi.fn() }));
vi.mock("$lib/updates", () => ({ useAppUpdate: () => ({ zeroUpdateNeeded: vi.fn() }) }));
vi.mock("$lib/utils", () => ({ dev: false }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

const mountWorkspace = (memberId: string, orgId: string) => {
  mocks.auth.mockReturnValue({ userId: "user-1", memberId, orgId });
  const mounted = render(ZeroInit, {
    kvStore: "mem",
    children: createRawSnippet(() => ({ render: () => "<span></span>" })),
  });
  flushSync();
  const client = mocks.clients.at(-1);
  if (!client) throw new Error("Zero client was not created");

  return { mounted, client };
};

describe("ZeroInit workspace isolation", () => {
  beforeEach(() => {
    mocks.clients.length = 0;
  });

  afterEach(async () => {
    cleanup();
    await vi.waitFor(() => expect(mocks.clients.every((client) => client.closed)).toBe(true));
  });

  it("uses distinct storage and sync groups for different workspace memberships of one user", async () => {
    const first = mountWorkspace("member-1", "org-1");
    const second = mountWorkspace("member-2", "org-2");

    expect(first.client.userID).toBe(second.client.userID);
    expect(first.client.idbName).not.toBe(second.client.idbName);
    expect(await first.client.clientGroupID).not.toBe(await second.client.clientGroupID);
  });

  it("closes the previous workspace client when the provider is replaced", async () => {
    const first = mountWorkspace("member-1", "org-1");
    await first.mounted.unmount();
    const second = mountWorkspace("member-2", "org-2");

    await vi.waitFor(() => expect(first.client.closed).toBe(true));
    expect(second.client.closed).toBe(false);
    expect(mocks.clients.filter((client) => !client.closed)).toEqual([second.client]);
  });

  it("closes a provider removed before its first effect flush", async () => {
    mocks.auth.mockReturnValue({ userId: "user-1", memberId: "member-1", orgId: "org-1" });
    const component = mount(ZeroInit, {
      target: document.createElement("div"),
      props: {
        kvStore: "mem",
        children: createRawSnippet(() => ({ render: () => "<span></span>" })),
      },
    });
    const client = mocks.clients.at(-1);
    if (!client) throw new Error("Zero client missing");
    const close = vi.spyOn(client, "close");
    await unmount(component);
    flushSync();

    expect(close).toHaveBeenCalled();
    await vi.waitFor(() => expect(client.closed).toBe(true));
  });

  it("reuses the same workspace storage when its provider is remounted", async () => {
    const first = mountWorkspace("member-1", "org-1");
    const group = await first.client.clientGroupID;
    await first.mounted.unmount();
    const second = mountWorkspace("member-1", "org-1");

    expect(second.client.idbName).toBe(first.client.idbName);
    expect(await second.client.clientGroupID).toBe(group);
  });
});
