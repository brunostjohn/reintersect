import { cleanup, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import DeleteReplyDialog from "./DeleteReplyDialog.svelte";

const VIEWER = "member-me";
const ADMIN_COPY = "This removes Ana Lima's reply for everyone. It can't be undone.";
const AUTHOR_COPY = "This deletes your reply for everyone. It can't be undone.";

vi.mock("@reintersect/zero", () => ({ mutators: { comment: { delete: vi.fn() } } }));

vi.mock("$lib/components/zero", () => ({
  useRowSync: () => undefined,
  useZeroMutation: () => ({ isPending: false, isPendingFor: () => false, mutate: vi.fn() }),
}));

const AUTH_CONTEXT = new Map([[AUTH_CTX_KEY, { memberId: VIEWER, orgId: "org-1", userId: "u-1" }]]);

const renderDialog = (authorId: string) =>
  render(DeleteReplyDialog, {
    props: { open: true, replyId: "reply-1", authorId, authorName: "Ana Lima", onDeleted: vi.fn() },
    context: AUTH_CONTEXT,
  });

beforeEach(() => {
  cleanup();
});

describe("DeleteReplyDialog", () => {
  it("keeps the author's own confirmation copy", async () => {
    renderDialog(VIEWER);

    expect(await screen.findByRole("button", { name: "Delete my reply" })).toBeTruthy();
    expect(screen.getByText(AUTHOR_COPY)).toBeTruthy();
    expect(screen.queryByText(ADMIN_COPY)).toBeNull();
  });

  it("names the author when a circle admin deletes somebody else's reply", async () => {
    renderDialog("member-other");

    expect(await screen.findByRole("button", { name: "Delete reply" })).toBeTruthy();
    expect(screen.getByText(ADMIN_COPY)).toBeTruthy();
    expect(screen.queryByText(AUTHOR_COPY)).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete my reply" })).toBeNull();
  });
});
