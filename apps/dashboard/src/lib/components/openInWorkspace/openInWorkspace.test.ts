import type { QueryClient } from "@tanstack/svelte-query";
import { Option } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openInWorkspace, openInWorkspaceIntent } from "./openInWorkspace";

const mocks = vi.hoisted(() => ({
  goto: vi.fn(),
  list: vi.fn(),
  setActive: vi.fn(),
  refetchQueries: vi.fn(),
}));

vi.mock("$app/navigation", () => ({ goto: mocks.goto }));

vi.mock("$lib/authClient", () => ({
  auth: { organization: { list: mocks.list, setActive: mocks.setActive } },
}));

const RECAP = "circles/launch/conversation/post-1/call/call-1/summary";

const queryClient = { refetchQueries: mocks.refetchQueries } as unknown as QueryClient;

const intentTo = (workspaceId: string, targetPath: string) => ({
  organizationId: workspaceId,
  targetPath,
});

beforeEach(() => {
  mocks.goto.mockResolvedValue(undefined);
  mocks.setActive.mockResolvedValue(undefined);
  mocks.refetchQueries.mockResolvedValue(undefined);
  mocks.list.mockResolvedValue({ data: [{ id: "org-1" }, { id: "org-2" }], error: null });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("reading an open-in-workspace link", () => {
  it("opens an in-app recap with its query and hash", () => {
    expect(
      openInWorkspaceIntent({
        workspaceId: "org-2",
        target: RECAP,
        search: "?source=share&segment=12",
        hash: "",
      }),
    ).toEqual(Option.some(intentTo("org-2", `/${RECAP}?source=share&segment=12`)));
  });

  it("opens a call's card in its conversation", () => {
    expect(
      openInWorkspaceIntent({
        workspaceId: "org-2",
        target: "circles/launch/conversation/post-1",
        search: "?call=call-1",
        hash: "",
      }),
    ).toEqual(Option.some(intentTo("org-2", "/circles/launch/conversation/post-1?call=call-1")));
  });

  it.each([
    ["an unknown page", "org-2", "settings/billing"],
    ["another site", "org-2", "/evil.example/circles/launch"],
    ["no page at all", "org-2", undefined],
    ["no workspace", "", RECAP],
    ["a blank workspace", "  ", RECAP],
  ])("goes nowhere for %s", (_, workspaceId, target) => {
    expect(openInWorkspaceIntent({ workspaceId, target, search: "", hash: "" })).toEqual(
      Option.none(),
    );
  });
});

describe("opening a link in a workspace", () => {
  it("navigates straight there when the workspace is already active", async () => {
    await expect(
      openInWorkspace({
        currentOrganizationId: "org-2",
        intent: intentTo("org-2", `/${RECAP}`),
        queryClient,
      }),
    ).resolves.toBe("opened");

    expect(mocks.list).not.toHaveBeenCalled();
    expect(mocks.setActive).not.toHaveBeenCalled();
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith(`/${RECAP}`, { replaceState: true });
  });

  it("checks membership, switches, refreshes the session and then navigates", async () => {
    await expect(
      openInWorkspace({
        currentOrganizationId: "org-1",
        intent: intentTo("org-2", `/${RECAP}?segment=12`),
        queryClient,
      }),
    ).resolves.toBe("opened");

    expect(mocks.setActive).toHaveBeenCalledExactlyOnceWith({
      organizationId: "org-2",
      fetchOptions: { throw: true },
    });
    expect(mocks.refetchQueries).toHaveBeenCalledExactlyOnceWith({ queryKey: ["authContext"] });
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith(`/${RECAP}?segment=12`, {
      replaceState: true,
    });
    expect(mocks.list.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.setActive.mock.invocationCallOrder[0] ?? 0,
    );
    expect(mocks.setActive.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.goto.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("never switches to a workspace the viewer doesn't belong to", async () => {
    await expect(
      openInWorkspace({
        currentOrganizationId: "org-1",
        intent: intentTo("org-9", `/${RECAP}`),
        queryClient,
      }),
    ).resolves.toBe("notMember");

    expect(mocks.setActive).not.toHaveBeenCalled();
    expect(mocks.goto).not.toHaveBeenCalled();
  });

  it("fails without switching when the workspaces can't be listed", async () => {
    mocks.list.mockResolvedValue({ data: null, error: { status: 500 } });

    await expect(
      openInWorkspace({
        currentOrganizationId: "org-1",
        intent: intentTo("org-2", `/${RECAP}`),
        queryClient,
      }),
    ).rejects.toThrow();

    expect(mocks.setActive).not.toHaveBeenCalled();
    expect(mocks.goto).not.toHaveBeenCalled();
  });
});
