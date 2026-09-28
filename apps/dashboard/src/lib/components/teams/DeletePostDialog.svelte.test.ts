import { cleanup, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import DeletePostDialog from "./DeletePostDialog.svelte";

const VIEWER = "member-me";
const ADMIN_COPY = "This removes Ana Lima's conversation for everyone. It can't be undone.";
const AUTHOR_COPY =
  "This deletes your conversation and its replies for everyone. It can't be undone.";

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

vi.mock("@reintersect/zero", () => ({ mutators: { post: { delete: vi.fn() } } }));

vi.mock("$lib/components/zero", () => ({
  useRowSync: () => undefined,
  useZeroMutation: () => ({ isPending: false, isPendingFor: () => false, mutate: vi.fn() }),
}));

const AUTH_CONTEXT = new Map([[AUTH_CTX_KEY, { memberId: VIEWER, orgId: "org-1", userId: "u-1" }]]);

const renderDialog = (authorId: string) =>
  render(DeletePostDialog, {
    props: { open: true, postId: "post-1", teamSlug: "design", authorId, authorName: "Ana Lima" },
    context: AUTH_CONTEXT,
  });

beforeEach(() => {
  cleanup();
});

describe("DeletePostDialog", () => {
  it("shows a skeleton until the other author's name has loaded", async () => {
    render(DeletePostDialog, {
      props: { open: true, postId: "post-1", teamSlug: "design", authorId: "member-other" },
      context: AUTH_CONTEXT,
    });

    const dialog = await screen.findByRole("alertdialog");

    expect(dialog.querySelector(".shimmer-block")?.tagName).toBe("SPAN");
    expect(dialog.textContent).not.toContain("undefined");
    expect(dialog.textContent).not.toContain("Unknown member");
  });

  it("keeps the author's own confirmation copy", async () => {
    renderDialog(VIEWER);

    expect(await screen.findByRole("button", { name: "Delete conversation" })).toBeTruthy();
    expect(screen.getByText(AUTHOR_COPY)).toBeTruthy();
    expect(screen.queryByText(ADMIN_COPY)).toBeNull();
  });

  it("names the author when a circle admin deletes somebody else's conversation", async () => {
    renderDialog("member-other");

    expect(await screen.findByRole("button", { name: "Delete conversation" })).toBeTruthy();
    expect(screen.getByText(ADMIN_COPY)).toBeTruthy();
    expect(screen.queryByText(AUTHOR_COPY)).toBeNull();
  });
});
