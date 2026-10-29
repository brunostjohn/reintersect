import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
import type { StoryShareRefusal } from "./storySources";
import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PublicLinkDialog from "./PublicLinkDialog.svelte";

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  copy: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

const LINK_URL = "https://shared.reintersect.com/post/token-1";

const LINK = {
  id: "link-1",
  kind: "post",
  token: "token-1",
  title: "Launch plan",
  includeReplies: true,
  includePeople: false,
  shape: "whole",
  snapshotAt: Date.UTC(2026, 9, 7, 15, 4),
  sourceCountAtSnapshot: 2,
  decisionId: null,
  createdById: "member-1",
};

const POST = {
  kind: "post",
  postId: "post-1",
  teamId: "team-1",
  replyCount: 2,
  unsupported: false,
} satisfies PublicLinkSource;

const PASSPORT = {
  kind: "passport",
  memberId: "member-1",
  nodeCount: 40,
} satisfies PublicLinkSource;

const PASSPORT_LINK = {
  ...LINK,
  kind: "passport",
  title: "Bruno St John",
  includeReplies: false,
  sourceCountAtSnapshot: 34,
};

const CONVERSATION = {
  kind: "chatConversation",
  postId: "post-1",
  teamId: "team-1",
  messageCount: 12,
  cardRevision: 4,
  phaseChangedAt: 1000,
  currentDecisionId: null,
  unsupported: false,
} satisfies PublicLinkSource;

const CONVERSATION_LINK = {
  ...LINK,
  kind: "chatConversation",
  title: "Pricing page",
  includeReplies: false,
};

const MESSAGE = {
  kind: "chatMessage",
  messageId: "message-1",
  teamId: "team-1",
  editedAt: null,
  unsupported: false,
} satisfies PublicLinkSource;

const MESSAGE_LINK = {
  ...LINK,
  kind: "chatMessage",
  title: "Thursday works",
  includeReplies: false,
};

const STORY = {
  kind: "story",
  storyId: "story-1",
  teamId: null,
  audience: "workspace",
  ownerMemberId: null,
  closed: false,
  docRevision: 14,
} satisfies PublicLinkSource;

const STORY_LINK = {
  ...LINK,
  kind: "story",
  title: "Mobile app launch",
  includeReplies: false,
  sourceCountAtSnapshot: 14,
};

const sharedStore = () => ({
  ready: true,
  visible: true,
  shareable: true,
  refusal: null as StoryShareRefusal | null,
  workspaceEnabled: true,
  link: LINK as typeof LINK | undefined,
  url: LINK_URL as string | null,
  embedCode: "<iframe></iframe>" as string | null,
  sharerName: null as string | null,
  canWiden: true,
  pending: null as "create" | "update" | null,
  freshness: { tag: "asOf" } as { readonly tag: string; readonly count?: number } | null,
  loadFailed: false,
  create: vi.fn(),
  update: vi.fn(),
  stop: vi.fn(),
  retry: vi.fn(),
});

const store = $state(sharedStore());

vi.mock("./usePublicLink.svelte", () => ({ usePublicLink: () => store }));

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));

vi.mock("svelte-sonner", () => ({
  toast: { error: mocks.toastError, success: mocks.toastSuccess },
}));

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  copyTextToClipboard: mocks.copy,
}));

const renderDialog = (overrides: Partial<ReturnType<typeof sharedStore>> = {}) => {
  Object.assign(store, sharedStore(), overrides);

  return render(PublicLinkDialog, { props: { open: true, source: POST, entry: "post_menu" } });
};

const renderPassport = (overrides: Partial<ReturnType<typeof sharedStore>> = {}) => {
  Object.assign(store, sharedStore(), { link: PASSPORT_LINK }, overrides);

  return render(PublicLinkDialog, {
    props: { open: true, source: PASSPORT, entry: "passport_chrome" },
  });
};

const renderConversation = (overrides: Partial<ReturnType<typeof sharedStore>> = {}) => {
  Object.assign(store, sharedStore(), { link: CONVERSATION_LINK }, overrides);

  return render(PublicLinkDialog, {
    props: { open: true, source: CONVERSATION, entry: "conversation_menu" },
  });
};

const renderMessage = (overrides: Partial<ReturnType<typeof sharedStore>> = {}) => {
  Object.assign(store, sharedStore(), { link: MESSAGE_LINK }, overrides);

  return render(PublicLinkDialog, {
    props: { open: true, source: MESSAGE, entry: "message_menu" },
  });
};

const renderStory = (overrides: Partial<ReturnType<typeof sharedStore>> = {}) => {
  Object.assign(store, sharedStore(), { link: STORY_LINK }, overrides);

  return render(PublicLinkDialog, {
    props: { open: true, source: STORY, entry: "story_header" },
  });
};

const footerLine = (line: string) =>
  screen.findByText((_, element) =>
    Boolean(element?.tagName === "P" && element.textContent?.includes(line)),
  );

const updateButton = () => screen.findByRole("button", { name: m.public_links_dialog_update() });

const announcement = (button: HTMLElement) => button.querySelector("[aria-live]")?.textContent;

const repliesSwitch = () =>
  screen.findByRole("switch", {
    name: (name) => name.startsWith(m.public_links_dialog_replies_label()),
  });

const peopleSwitch = () =>
  screen.findByRole("switch", {
    name: (name) => name.startsWith(m.public_links_dialog_people_label()),
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.copy.mockResolvedValue(undefined);
});

afterEach(cleanup);

describe("PublicLinkDialog", () => {
  it("asks before updating, restores the footer on Cancel and rotates on confirm", async () => {
    renderDialog();

    await fireEvent.click(await updateButton());

    expect(screen.getByText(m.public_links_confirm_update())).toBeTruthy();

    await fireEvent.click(screen.getByRole("button", { name: m.common_actions_cancel() }));

    expect(screen.queryByText(m.public_links_confirm_update())).toBeNull();
    expect(store.update).not.toHaveBeenCalled();

    await fireEvent.click(await updateButton());
    await fireEvent.click(await updateButton());

    expect(store.update).toHaveBeenCalledWith(true);
    expect(screen.queryByText(m.public_links_confirm_update())).toBeNull();
  });

  it("asks the same confirm when Include replies flips on a shared post and reverts on Cancel", async () => {
    renderDialog();

    const toggle = await repliesSwitch();

    expect(toggle.getAttribute("aria-checked")).toBe("true");

    await fireEvent.click(toggle);

    expect(screen.getByText(m.public_links_confirm_replies_off())).toBeTruthy();
    expect(toggle.getAttribute("aria-checked")).toBe("false");

    await fireEvent.click(screen.getByRole("button", { name: m.common_actions_cancel() }));

    expect(screen.queryByText(m.public_links_confirm_replies_off())).toBeNull();
    expect(toggle.getAttribute("aria-checked")).toBe("true");

    await fireEvent.click(toggle);
    await fireEvent.click(await updateButton());

    expect(store.update).toHaveBeenCalledWith(false);
  });

  it("uses the local Include replies choice when creating", async () => {
    renderDialog({ link: undefined, url: null, embedCode: null, freshness: null });

    await fireEvent.click(await repliesSwitch());
    await fireEvent.click(screen.getByRole("button", { name: m.public_links_dialog_create() }));

    expect(store.create).toHaveBeenCalledWith(false);
    expect(screen.queryByText(m.public_links_confirm_replies_off())).toBeNull();
  });

  it("waits for the link before offering Create or Include replies", async () => {
    renderDialog({ ready: false, link: undefined, url: null, embedCode: null, freshness: null });

    expect(
      await screen.findByRole("heading", { name: m.public_links_dialog_title_post() }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: m.public_links_dialog_create() })).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("hides Create when an admin turned public links off", async () => {
    renderDialog({
      workspaceEnabled: false,
      shareable: false,
      link: undefined,
      url: null,
      embedCode: null,
      freshness: null,
    });

    expect(await screen.findByText(m.public_links_dialog_disabled_title())).toBeTruthy();
    expect(screen.getByText(m.public_links_dialog_disabled_hint())).toBeTruthy();
    expect(screen.queryByRole("button", { name: m.public_links_dialog_create() })).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it.each([
    ["with a link", { loadFailed: true }],
    [
      "before the link loaded",
      { loadFailed: true, ready: false, link: undefined, url: null, embedCode: null },
    ],
  ])("shows its own failed state %s, offers only Try again and retries", async (_, overrides) => {
    renderDialog(overrides);

    expect(await screen.findByText(m.public_links_dialog_load_failed())).toBeTruthy();
    expect(screen.getByText(m.common_feedback_check_connection_then_try_again())).toBeTruthy();
    expect(screen.queryByText(m.public_links_dialog_off_title())).toBeNull();
    expect(screen.queryByText(m.public_links_dialog_on_title())).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();

    for (const name of [
      m.public_links_dialog_create(),
      m.public_links_dialog_stop(),
      m.common_actions_copy(),
      m.public_links_dialog_update(),
      m.public_links_dialog_embed_copy(),
    ]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }

    await fireEvent.click(screen.getByRole("button", { name: m.common_actions_try_again() }));

    expect(store.retry).toHaveBeenCalledTimes(1);
  });

  it("shows only the link and Copy when the viewer cannot manage an existing link", async () => {
    renderDialog({ shareable: false });

    expect(await screen.findByRole("button", { name: m.common_actions_copy() })).toBeTruthy();
    expect(screen.queryByRole("button", { name: m.public_links_dialog_stop() })).toBeNull();
    expect(screen.queryByRole("button", { name: m.public_links_dialog_update() })).toBeNull();
    expect(screen.queryByRole("button", { name: m.public_links_dialog_embed_copy() })).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("morphs the link Copy button to Copied and captures public_link_copied without a toast", async () => {
    renderDialog();

    const copy = await screen.findByRole("button", { name: m.common_actions_copy() });

    await fireEvent.click(copy);

    await waitFor(() => expect(announcement(copy)).toBe(m.common_status_copied()));
    expect(mocks.copy).toHaveBeenCalledWith(LINK_URL);
    expect(mocks.capture).toHaveBeenCalledWith("public_link_copied", {
      link_kind: "post",
      target_link_id: "link-1",
      link_surface: "dialog",
    });
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("morphs Copy code to Copied and captures public_link_embed_copied without a toast", async () => {
    renderDialog();

    const copy = await screen.findByRole("button", { name: m.public_links_dialog_embed_copy() });

    await fireEvent.click(copy);

    await waitFor(() => expect(announcement(copy)).toBe(m.common_status_copied()));
    expect(mocks.copy).toHaveBeenCalledWith("<iframe></iframe>");
    expect(mocks.capture).toHaveBeenCalledWith("public_link_embed_copied", {
      link_kind: "post",
      target_link_id: "link-1",
    });
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });

  it("shows the failed state and the error toast when copying the link fails", async () => {
    mocks.copy.mockRejectedValue(new Error("denied"));
    renderDialog();

    const copy = await screen.findByRole("button", { name: m.common_actions_copy() });

    await fireEvent.click(copy);

    await waitFor(() => expect(announcement(copy)).toBe(m.common_feedback_copy_failed_try_again()));
    expect(mocks.toastError).toHaveBeenCalledWith(m.common_feedback_couldnt_copy_link());
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(mocks.capture).not.toHaveBeenCalledWith("public_link_copied", expect.anything());
  });

  it("shows the failed state and the error toast when copying the embed code fails", async () => {
    mocks.copy.mockRejectedValue(new Error("denied"));
    renderDialog();

    const copy = await screen.findByRole("button", { name: m.public_links_dialog_embed_copy() });

    await fireEvent.click(copy);

    await waitFor(() => expect(announcement(copy)).toBe(m.common_feedback_copy_failed_try_again()));
    expect(mocks.toastError).toHaveBeenCalledWith(m.common_feedback_copy_failed_try_again());
    expect(mocks.capture).not.toHaveBeenCalledWith("public_link_embed_copied", expect.anything());
  });

  it("captures public_link_dialog_opened once per open", async () => {
    renderDialog();

    await updateButton();

    expect(mocks.capture).toHaveBeenCalledTimes(1);
    expect(mocks.capture).toHaveBeenCalledWith("public_link_dialog_opened", {
      link_kind: "post",
      entry: "post_menu",
      has_link: true,
    });
  });
});

describe("PublicLinkDialog for a passport", () => {
  it("offers Show people, off by default, and creates with the local choice", async () => {
    renderPassport({ link: undefined, url: null, embedCode: null, freshness: null });

    expect(
      await screen.findByRole("heading", { name: m.public_links_dialog_title_passport() }),
    ).toBeTruthy();

    const toggle = await peopleSwitch();

    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByText(m.public_links_dialog_replies_label())).toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: m.public_links_dialog_create() }));

    expect(store.create).toHaveBeenLastCalledWith(false);

    await fireEvent.click(toggle);
    await fireEvent.click(screen.getByRole("button", { name: m.public_links_dialog_create() }));

    expect(store.create).toHaveBeenLastCalledWith(true);
    expect(screen.queryByText(m.public_links_confirm_people_on())).toBeNull();
  });

  it("confirms an update when Show people flips on a shared passport and reverts on Cancel", async () => {
    renderPassport();

    expect(await screen.findByText(m.public_links_dialog_on_hint_passport())).toBeTruthy();

    const toggle = await peopleSwitch();

    await fireEvent.click(toggle);

    expect(screen.getByText(m.public_links_confirm_people_on())).toBeTruthy();
    expect(toggle.getAttribute("aria-checked")).toBe("true");

    await fireEvent.click(screen.getByRole("button", { name: m.common_actions_cancel() }));

    expect(screen.queryByText(m.public_links_confirm_people_on())).toBeNull();
    expect(toggle.getAttribute("aria-checked")).toBe("false");

    await fireEvent.click(toggle);
    await fireEvent.click(await updateButton());

    expect(store.update).toHaveBeenCalledWith(true);
  });

  it("confirms hiding people again on a link that shows them", async () => {
    renderPassport({ link: { ...PASSPORT_LINK, includePeople: true } });

    expect(await screen.findByText(m.public_links_dialog_on_hint_passport_people())).toBeTruthy();

    const toggle = await peopleSwitch();

    expect(toggle.getAttribute("aria-checked")).toBe("true");

    await fireEvent.click(toggle);

    expect(screen.getByText(m.public_links_confirm_people_off())).toBeTruthy();

    await fireEvent.click(await updateButton());

    expect(store.update).toHaveBeenCalledWith(false);
  });

  it("keeps the people choice when the footer updates the link", async () => {
    renderPassport({
      link: { ...PASSPORT_LINK, includePeople: true },
      freshness: { tag: "newThings", count: 6 },
    });

    const grown = m.public_links_dialog_new_on_map({ count: 6, time: "" }).trim();

    expect(
      await screen.findByText((_, element) =>
        Boolean(element?.tagName === "P" && element.textContent?.includes(grown)),
      ),
    ).toBeTruthy();

    await fireEvent.click(await updateButton());

    expect(screen.getByText(m.public_links_confirm_update())).toBeTruthy();

    await fireEvent.click(await updateButton());

    expect(store.update).toHaveBeenCalledWith(true);
  });

  it("captures the open with the passport kind and entry", async () => {
    renderPassport();

    await updateButton();

    expect(mocks.capture).toHaveBeenCalledWith("public_link_dialog_opened", {
      link_kind: "passport",
      entry: "passport_chrome",
      has_link: true,
    });
  });
});

describe("PublicLinkDialog for a chat conversation", () => {
  it("offers only the outcome first and by default, and the whole conversation by name", async () => {
    renderConversation({ link: undefined, url: null, embedCode: null, freshness: null });

    const outcome = await screen.findByTestId("public-link-shape-outcome");
    const whole = screen.getByTestId("public-link-shape-whole");
    const [first] = screen.getAllByRole("radio");

    expect(first).toBe(outcome);
    expect(outcome.getAttribute("aria-checked")).toBe("true");
    expect(whole.getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByRole("switch")).toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: m.public_links_dialog_create() }));

    expect(store.create).toHaveBeenLastCalledWith(false, "outcome");

    await fireEvent.click(whole);

    expect(whole.getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByText(m.public_links_confirm_shape_whole())).toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: m.public_links_dialog_create() }));

    expect(store.create).toHaveBeenLastCalledWith(false, "whole");
  });

  it("says how many messages the whole conversation would make public", async () => {
    renderConversation({ link: undefined, url: null, embedCode: null, freshness: null });

    expect((await screen.findByTestId("public-link-shape-whole-hint")).textContent?.trim()).toBe(
      m.public_links_dialog_shape_whole_hint_count({ count: 12 }),
    );
  });

  it("says every message becomes public when the conversation has none counted yet", async () => {
    Object.assign(store, sharedStore(), { link: undefined, url: null, embedCode: null });

    render(PublicLinkDialog, {
      props: {
        open: true,
        source: { ...CONVERSATION, messageCount: 0 },
        entry: "conversation_menu",
      },
    });

    expect((await screen.findByTestId("public-link-shape-whole-hint")).textContent?.trim()).toBe(
      m.public_links_dialog_shape_whole_hint(),
    );
  });

  it("confirms a change of shape on a shared link, reverts on Cancel and updates to it", async () => {
    renderConversation();

    expect(await screen.findByText(m.public_links_dialog_on_hint_conversation())).toBeTruthy();

    const outcome = await screen.findByTestId("public-link-shape-outcome");

    await fireEvent.click(outcome);

    expect(screen.getByText(m.public_links_confirm_shape_outcome())).toBeTruthy();
    expect(outcome.getAttribute("aria-checked")).toBe("true");

    await fireEvent.click(screen.getByRole("button", { name: m.common_actions_cancel() }));

    expect(screen.queryByText(m.public_links_confirm_shape_outcome())).toBeNull();
    expect(outcome.getAttribute("aria-checked")).toBe("false");
    expect(store.update).not.toHaveBeenCalled();

    await fireEvent.click(outcome);
    await fireEvent.click(await updateButton());

    expect(store.update).toHaveBeenCalledWith(false, "outcome");
  });

  it("confirms going back to the whole conversation from an outcome link", async () => {
    renderConversation({ link: { ...CONVERSATION_LINK, shape: "outcome" } });

    expect(await screen.findByText(m.public_links_dialog_on_hint_outcome())).toBeTruthy();

    await fireEvent.click(await screen.findByTestId("public-link-shape-whole"));

    expect(screen.getByText(m.public_links_confirm_shape_whole_count({ count: 12 }))).toBeTruthy();

    await fireEvent.click(await updateButton());

    expect(store.update).toHaveBeenCalledWith(false, "whole");
  });

  it("keeps the shape when the footer updates an outcome that has moved on", async () => {
    renderConversation({
      link: { ...CONVERSATION_LINK, shape: "outcome" },
      freshness: { tag: "movedOn" },
    });

    expect(await footerLine(m.public_links_dialog_moved_on({ time: "" }).trim())).toBeTruthy();
    expect(
      (await screen.findByTestId("public-link-shape-outcome")).getAttribute("aria-checked"),
    ).toBe("true");

    await fireEvent.click(await updateButton());

    expect(screen.getByText(m.public_links_confirm_update())).toBeTruthy();

    await fireEvent.click(await updateButton());

    expect(store.update).toHaveBeenCalledWith(false);
  });

  it("counts new messages on a whole conversation and captures the open with its entry", async () => {
    renderConversation({ freshness: { tag: "newMessages", count: 3 } });

    expect(
      await footerLine(m.public_links_dialog_new_messages({ count: 3, time: "" }).trim()),
    ).toBeTruthy();
    expect(mocks.capture).toHaveBeenCalledWith("public_link_dialog_opened", {
      link_kind: "chatConversation",
      entry: "conversation_menu",
      has_link: true,
    });
  });
});

describe("PublicLinkDialog for a chat message", () => {
  it("offers no choices and creates the link", async () => {
    renderMessage({ link: undefined, url: null, embedCode: null, freshness: null });

    expect(
      await screen.findByRole("heading", { name: m.public_links_dialog_title_message() }),
    ).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByTestId("public-link-shape")).toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: m.public_links_dialog_create() }));

    expect(store.create).toHaveBeenCalledWith(false);
  });

  it("says the message changed since the snapshot and updates on confirm", async () => {
    renderMessage({ freshness: { tag: "edited" } });

    expect(await screen.findByText(m.public_links_dialog_on_hint_message())).toBeTruthy();
    expect(await footerLine(m.public_links_dialog_edited({ time: "" }).trim())).toBeTruthy();

    await fireEvent.click(await updateButton());
    await fireEvent.click(await updateButton());

    expect(store.update).toHaveBeenCalledWith(false);
    expect(mocks.capture).toHaveBeenCalledWith("public_link_dialog_opened", {
      link_kind: "chatMessage",
      entry: "message_menu",
      has_link: true,
    });
  });
});

describe("PublicLinkDialog for a story", () => {
  const NO_LINK = { link: undefined, url: null, embedCode: null, freshness: null };

  it("names the story, offers no choices and creates the link", async () => {
    renderStory(NO_LINK);

    expect(
      await screen.findByRole("heading", { name: m.public_links_dialog_title_story() }),
    ).toBeTruthy();
    expect(screen.getByText(m.public_links_dialog_off_hint())).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByTestId("public-link-shape")).toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: m.public_links_dialog_create() }));

    expect(store.create).toHaveBeenCalledWith(false);
    expect(mocks.capture).toHaveBeenCalledWith("public_link_dialog_opened", {
      link_kind: "story",
      entry: "story_header",
      has_link: false,
    });
  });

  it("says the story has changed since the snapshot and updates on confirm", async () => {
    renderStory({ freshness: { tag: "movedOn" } });

    expect(await screen.findByText(m.public_links_dialog_on_hint_story())).toBeTruthy();
    expect(
      await footerLine(m.public_links_dialog_story_moved_on({ time: "" }).trim()),
    ).toBeTruthy();

    await fireEvent.click(await updateButton());

    expect(screen.getByText(m.public_links_confirm_update())).toBeTruthy();

    await fireEvent.click(await updateButton());

    expect(store.update).toHaveBeenCalledWith(false);
  });

  it.each([
    ["between two people", "pair_story", m.public_links_refused_pair_story()],
    [
      "from someone else's agent chat",
      "not_owner",
      m.public_links_refused_story_owner({ noun: "agent" }),
    ],
    ["that was merged or dismissed", "story_closed", m.public_links_refused_story_closed()],
    [
      "in a circle shared with another workspace",
      "external_circle",
      m.public_links_refused_story_external(),
    ],
  ] as const)("says why a story %s can't be shared, with no Create", async (_, refusal, hint) => {
    renderStory({ ...NO_LINK, shareable: false, refusal });

    expect(await screen.findByText(hint)).toBeTruthy();
    expect(screen.getByText(m.public_links_dialog_off_title())).toBeTruthy();
    expect(screen.queryByText(m.public_links_dialog_off_hint())).toBeNull();
    expect(screen.queryByRole("button", { name: m.public_links_dialog_create() })).toBeNull();
  });

  it("gives the admin's switch first when public links are off", async () => {
    renderStory({ ...NO_LINK, shareable: false, workspaceEnabled: false, refusal: "pair_story" });

    expect(await screen.findByText(m.public_links_dialog_disabled_hint())).toBeTruthy();
    expect(screen.getByText(m.public_links_dialog_disabled_title())).toBeTruthy();
    expect(screen.queryByText(m.public_links_refused_pair_story())).toBeNull();
    expect(screen.queryByRole("button", { name: m.public_links_dialog_create() })).toBeNull();
  });
});

describe("PublicLinkDialog for a conversation shared by someone else", () => {
  it("hides Update on a whole conversation link and still offers only the outcome", async () => {
    renderConversation({ canWiden: false, sharerName: "Ana Kim" });

    const outcome = await screen.findByTestId("public-link-shape-outcome");

    expect(screen.queryByRole("button", { name: m.public_links_dialog_update() })).toBeNull();

    await fireEvent.click(outcome);
    await fireEvent.click(await updateButton());

    expect(store.update).toHaveBeenCalledWith(false, "outcome");
  });

  it("hides the shape choice on an outcome link they cannot widen, and keeps Update", async () => {
    renderConversation({
      canWiden: false,
      sharerName: "Ana Kim",
      link: { ...CONVERSATION_LINK, shape: "outcome" },
    });

    expect(await updateButton()).toBeTruthy();
    expect(screen.queryByTestId("public-link-shape")).toBeNull();
  });
});

describe("PublicLinkDialog updating a whole conversation link", () => {
  it("says how many new messages the update makes public", async () => {
    renderConversation({ freshness: { tag: "newMessages", count: 3 } });

    await fireEvent.click(await updateButton());

    expect(screen.getByText(m.public_links_confirm_update_whole_count({ count: 3 }))).toBeTruthy();
  });

  it("names no number when nothing new was counted", async () => {
    renderConversation({ freshness: { tag: "asOf" } });

    await fireEvent.click(await updateButton());

    expect(screen.getByText(m.public_links_confirm_update_whole())).toBeTruthy();
  });
});
