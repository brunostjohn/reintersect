import type { ConversationEventReply } from "./types";
import { cleanup, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import DeleteReplyDialog from "./DeleteReplyDialog.svelte";

const VIEWER = "member-me";
const OTHER = "member-other";
const AGENT = "reintersect";
const OTHER_COPY = "This removes Ana Lima's reply for everyone. It can't be undone.";
const OWN_COPY = "This deletes your reply for everyone. It can't be undone.";
const AGENT_COPY = "This removes Reintersect's reply for everyone. It can't be undone.";
const AGENT_RUN_COPY =
  "This removes Reintersect's reply for everyone, but the clanker run it started keeps going. It can't be undone.";
const AGENT_DECISION_COPY =
  "This removes Reintersect's reply for everyone, but not the decision on this conversation. It can't be undone.";

vi.mock("@reintersect/zero", () => ({ mutators: { comment: { delete: vi.fn() } } }));

vi.mock("$lib/components/zero", () => ({
  useRowSync: () => undefined,
  useZeroMutation: () => ({ isPending: false, isPendingFor: () => false, mutate: vi.fn() }),
}));

vi.mock("$lib/preferences", () => ({ useAgentNoun: () => ({ lower: "clanker" }) }));

const AUTH_CONTEXT = new Map([[AUTH_CTX_KEY, { memberId: VIEWER, orgId: "org-1", userId: "u-1" }]]);

const paragraph = { type: "paragraph", content: [{ type: "text", text: "On it." }] };

const memberReply = (authorId: string) =>
  ({
    id: "reply-1",
    authorId,
    triggeredByMemberId: null,
    author: {
      id: authorId,
      kind: "member",
      member: { id: authorId, user: { id: `user-${authorId}`, name: "Ana Lima" } },
    },
    content: { type: "doc", content: [paragraph] },
  }) as unknown as ConversationEventReply;

const agentReply = (blocks: ReadonlyArray<"run" | "decision">) =>
  ({
    id: "reply-agent",
    authorId: AGENT,
    triggeredByMemberId: VIEWER,
    author: { id: AGENT, kind: "agent", member: null, appStream: null },
    content: {
      type: "doc",
      content: [
        paragraph,
        ...blocks.map((kind) => ({ type: "agentBlock", attrs: { kind, id: `${kind}-1` } })),
      ],
    },
  }) as unknown as ConversationEventReply;

const renderDialog = (reply: ConversationEventReply) =>
  render(DeleteReplyDialog, {
    props: { open: true, reply, onDeleted: vi.fn() },
    context: AUTH_CONTEXT,
  });

beforeEach(() => {
  cleanup();
});

describe("DeleteReplyDialog", () => {
  it("shows a skeleton until the other author's identity has loaded", async () => {
    renderDialog({ ...memberReply(OTHER), author: undefined });

    const dialog = await screen.findByRole("alertdialog");

    expect(dialog.querySelector(".shimmer-block")?.tagName).toBe("SPAN");
    expect(dialog.textContent).not.toContain("undefined");
    expect(dialog.textContent).not.toContain("Unknown member");
  });

  it("says the run keeps going when the agent reply started one", async () => {
    renderDialog(agentReply(["run"]));

    expect(await screen.findByText(AGENT_RUN_COPY)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete reply" })).toBeTruthy();
  });

  it("says the decision stays when the agent reply holds one", async () => {
    renderDialog(agentReply(["decision"]));

    expect(await screen.findByText(AGENT_DECISION_COPY)).toBeTruthy();
  });

  it("takes the first block when an agent reply somehow holds two", async () => {
    renderDialog(agentReply(["decision", "run"]));

    expect(await screen.findByText(AGENT_DECISION_COPY)).toBeTruthy();
  });

  it("names Reintersect for an agent reply without a block", async () => {
    renderDialog(agentReply([]));

    expect(await screen.findByText(AGENT_COPY)).toBeTruthy();
    expect(screen.queryByText(OWN_COPY)).toBeNull();
  });

  it("keeps the author's own confirmation copy", async () => {
    renderDialog(memberReply(VIEWER));

    expect(await screen.findByRole("button", { name: "Delete my reply" })).toBeTruthy();
    expect(screen.getByText(OWN_COPY)).toBeTruthy();
    expect(screen.queryByText(OTHER_COPY)).toBeNull();
  });

  it("names the author when a circle admin deletes somebody else's reply", async () => {
    renderDialog(memberReply(OTHER));

    expect(await screen.findByRole("button", { name: "Delete reply" })).toBeTruthy();
    expect(screen.getByText(OTHER_COPY)).toBeTruthy();
    expect(screen.queryByText(OWN_COPY)).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete my reply" })).toBeNull();
  });
});
