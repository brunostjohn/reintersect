import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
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

const sharedStore = () => ({
  ready: true,
  visible: true,
  shareable: true,
  workspaceEnabled: true,
  link: LINK as typeof LINK | undefined,
  url: LINK_URL as string | null,
  embedCode: "<iframe></iframe>" as string | null,
  sharerName: null as string | null,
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
