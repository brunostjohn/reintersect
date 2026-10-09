/// <reference types="jest" />

import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";
import { AccessibilityInfo, Share } from "react-native";
import { haptics } from "@/lib/haptics";
import { PublicLinkSheet } from "./PublicLinkSheet";

interface FakeStore {
  ready: boolean;
  shareable: boolean;
  workspaceEnabled: boolean;
  loadFailed: boolean;
  link: Record<string, unknown> | undefined;
  url: string | null;
  pending: "create" | "update" | null;
  sharerName: string | null;
  freshness: { tag: string; count?: number } | null;
  create: jest.Mock;
  update: jest.Mock;
  setIncludeReplies: jest.Mock;
  stop: jest.Mock;
  retry: jest.Mock;
}

const URL = `https://shared.test/post/${"a".repeat(43)}`;

const mockStore: { current?: FakeStore } = {};
const mockCapture = jest.fn();
const mockToast = jest.fn();

jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));
jest.mock("@reintersect/ui-react-native", () => {
  const { Pressable, Text, View } = require("react-native") as typeof import("react-native");
  return {
    Button: Pressable,
    Skeleton: View,
    Text,
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
  };
});
jest.mock("@/components/native/GlassSheet", () => ({
  GlassSheet: ({ open, children }: { open: boolean; children: ReactNode }) =>
    open ? children : null,
}));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: require("react-native").View },
  useAnimatedStyle: (style: () => object) => style(),
  withTiming: (value: unknown) => value,
}));
jest.mock("@/hooks/useTheme", () => ({ useTheme: () => ({}) }));
jest.mock("@/hooks/useStatusColor", () => ({ useStatusColor: () => "#16a34a" }));
jest.mock("@/lib/haptics", () => ({ haptics: { success: jest.fn() } }));
jest.mock("@/hooks/publicLinks/usePublicLink", () => ({
  usePublicLink: () => mockStore.current,
}));
jest.mock("@/lib/analytics", () => ({
  captureMobileEvent: (name: string, properties: unknown) => mockCapture(name, properties),
}));
jest.mock("@/lib/toast", () => ({ showToast: (toast: unknown) => mockToast(toast) }));
jest.mock("@/lib/calendarTime", () => ({
  calendarDate: () => "Oct 8, 2026",
  clockTime: () => "3:41 PM",
}));

const POST: PublicLinkSource = {
  kind: "post",
  postId: "post-1",
  teamId: "team-1",
  replyCount: 5,
  unsupported: false,
};

const DECISION: PublicLinkSource = {
  kind: "decision",
  postId: "post-1",
  teamId: "team-1",
  currentDecisionId: "decision-1",
  unsupported: false,
};

const LINK = { id: "link-1", kind: "post", includeReplies: true, snapshotAt: 1 };

const offStore = (overrides: Partial<FakeStore> = {}): FakeStore => ({
  ready: true,
  shareable: true,
  workspaceEnabled: true,
  loadFailed: false,
  link: undefined,
  url: null,
  pending: null,
  sharerName: null,
  freshness: null,
  create: jest.fn(),
  update: jest.fn(),
  setIncludeReplies: jest.fn(),
  stop: jest.fn(),
  retry: jest.fn(),
  ...overrides,
});

const onStore = (overrides: Partial<FakeStore> = {}) =>
  offStore({ link: LINK, url: URL, freshness: { tag: "asOf" }, ...overrides });

const renderSheet = (source: PublicLinkSource = POST) =>
  render(
    <PublicLinkSheet
      open
      source={source}
      entry="post_menu"
      onClose={jest.fn()}
      onDismiss={jest.fn()}
    />,
  );

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");

beforeEach(() => {
  announce.mockClear();
  mockCapture.mockReset();
  mockToast.mockReset();
  jest.mocked(Clipboard.setStringAsync).mockClear();
  jest.mocked(haptics.success).mockClear();
});

describe("PublicLinkSheet while the link is off", () => {
  it("offers Create link and includes replies on a post unless switched off", () => {
    mockStore.current = offStore();
    renderSheet();

    expect(screen.getByText(m.public_links_dialog_title_post())).toBeTruthy();
    expect(screen.getByText(m.public_links_dialog_off_title())).toBeTruthy();
    expect(screen.getByText(m.public_links_dialog_off_hint())).toBeTruthy();
    expect(screen.queryByTestId("publicLinkStop")).toBeNull();
    expect(screen.queryByTestId("publicLinkCopy")).toBeNull();
    expect(screen.getByTestId("publicLinkReplies").props.value).toBe(true);

    fireEvent.press(screen.getByTestId("publicLinkCreate"));
    expect(mockStore.current.create).toHaveBeenLastCalledWith(true);

    fireEvent(screen.getByTestId("publicLinkReplies"), "valueChange", false);
    fireEvent.press(screen.getByTestId("publicLinkCreate"));
    expect(mockStore.current.create).toHaveBeenLastCalledWith(false);
  });

  it("never asks about replies for a decision", () => {
    mockStore.current = offStore();
    renderSheet(DECISION);

    expect(screen.getByText(m.public_links_dialog_title_decision())).toBeTruthy();
    expect(screen.queryByTestId("publicLinkReplies")).toBeNull();

    fireEvent.press(screen.getByTestId("publicLinkCreate"));
    expect(mockStore.current.create).toHaveBeenCalledWith(false);
  });

  it("shows no action while loading and reports the dialog once it settles", () => {
    mockStore.current = offStore({ ready: false });

    const { rerender } = renderSheet();

    expect(screen.queryByTestId("publicLinkCreate")).toBeNull();
    expect(screen.queryByTestId("publicLinkStop")).toBeNull();
    expect(screen.queryByTestId("publicLinkRetry")).toBeNull();
    expect(mockCapture).not.toHaveBeenCalled();

    mockStore.current = offStore();
    rerender(
      <PublicLinkSheet
        open
        source={POST}
        entry="post_menu"
        onClose={jest.fn()}
        onDismiss={jest.fn()}
      />,
    );
    rerender(
      <PublicLinkSheet
        open
        source={POST}
        entry="post_menu"
        onClose={jest.fn()}
        onDismiss={jest.fn()}
      />,
    );
    expect(mockCapture).toHaveBeenCalledTimes(1);
    expect(mockCapture).toHaveBeenCalledWith("public_link_dialog_opened", {
      link_kind: "post",
      entry: "post_menu",
      has_link: false,
    });
  });

  it("says the link could not load, offers only Try again and retries", () => {
    mockStore.current = offStore({ ready: false, loadFailed: true });
    renderSheet();

    expect(screen.getByText(m.public_links_dialog_load_failed())).toBeTruthy();
    expect(screen.getByText(m.common_feedback_check_connection_then_try_again())).toBeTruthy();
    expect(screen.queryByText(m.public_links_dialog_off_title())).toBeNull();
    expect(announce).toHaveBeenCalledWith(m.public_links_dialog_load_failed());

    fireEvent.press(screen.getByTestId("publicLinkRetry"));
    expect(mockStore.current.retry).toHaveBeenCalledTimes(1);
  });

  it("never offers Create, Stop, the link or replies when only the link query failed", () => {
    mockStore.current = onStore({ loadFailed: true });
    renderSheet();

    expect(screen.getByText(m.public_links_dialog_load_failed())).toBeTruthy();
    expect(screen.getByTestId("publicLinkRetry")).toBeTruthy();
    expect(screen.queryByTestId("publicLinkCreate")).toBeNull();
    expect(screen.queryByTestId("publicLinkStop")).toBeNull();
    expect(screen.queryByTestId("publicLinkUrl")).toBeNull();
    expect(screen.queryByTestId("publicLinkReplies")).toBeNull();
    expect(screen.queryByTestId("publicLinkUpdate")).toBeNull();
  });

  it("explains an admin turned links off and offers nothing to do", () => {
    mockStore.current = onStore({ workspaceEnabled: false, shareable: false });
    renderSheet();

    expect(screen.getByText(m.public_links_dialog_disabled_title())).toBeTruthy();
    expect(screen.getByText(m.public_links_dialog_disabled_hint())).toBeTruthy();
    expect(screen.queryByTestId("publicLinkUrl")).toBeNull();
    expect(screen.queryByTestId("publicLinkCreate")).toBeNull();
    expect(screen.queryByTestId("publicLinkStop")).toBeNull();
  });
});

describe("PublicLinkSheet while the link is on", () => {
  it("shows the link with Copy, Share and Stop sharing, and no embed row", async () => {
    mockStore.current = onStore();

    const share = jest.spyOn(Share, "share").mockResolvedValue({ action: Share.sharedAction });

    renderSheet();

    expect(screen.getByText(m.public_links_dialog_on_title())).toBeTruthy();
    expect(screen.getByText(m.public_links_dialog_on_hint_post_replies())).toBeTruthy();
    expect(screen.getByTestId("publicLinkUrl")).toHaveTextContent(URL);
    expect(
      screen.getByLabelText(m.public_links_dialog_link_label()).props.accessibilityValue,
    ).toEqual({ text: URL });
    expect(screen.queryByTestId("publicLinkCreate")).toBeNull();
    expect(screen.queryByText(m.public_links_dialog_embed_label())).toBeNull();
    expect(screen.queryByText(m.public_links_dialog_embed_copy())).toBeNull();

    fireEvent.press(screen.getByTestId("publicLinkCopy"));
    await flush();
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(URL);

    fireEvent.press(screen.getByTestId("publicLinkShare"));
    await flush();
    expect(share).toHaveBeenCalledWith({ url: URL });

    const event = { link_kind: "post", target_link_id: "link-1", link_surface: "dialog" };

    expect(mockCapture).toHaveBeenCalledWith("public_link_copied", event);
    expect(mockCapture).toHaveBeenCalledWith("public_link_shared", event);

    fireEvent.press(screen.getByTestId("publicLinkStop"));
    expect(mockStore.current.stop).toHaveBeenCalledTimes(1);
    share.mockRestore();
  });

  it("morphs Copy into a check with a success haptic instead of a toast, then turns back", async () => {
    jest.useFakeTimers();
    mockStore.current = onStore();
    renderSheet();

    const check = () =>
      within(screen.getByTestId("publicLinkCopy")).getByTestId("copyFeedbackCheck");

    expect(check()).toHaveStyle({ opacity: 0 });

    fireEvent.press(screen.getByTestId("publicLinkCopy"));
    await act(() => Promise.resolve());

    expect(check()).toHaveStyle({ opacity: 1 });
    expect(haptics.success).toHaveBeenCalledTimes(1);
    expect(mockToast).not.toHaveBeenCalled();
    expect(mockCapture).toHaveBeenCalledWith("public_link_copied", {
      link_kind: "post",
      target_link_id: "link-1",
      link_surface: "dialog",
    });

    act(() => jest.advanceTimersByTime(1200));
    expect(check()).toHaveStyle({ opacity: 0 });
    jest.useRealTimers();
  });

  it("keeps the error toast and the copy icon when copying fails", async () => {
    jest.mocked(Clipboard.setStringAsync).mockRejectedValueOnce(new Error("denied"));
    mockStore.current = onStore();
    renderSheet();

    fireEvent.press(screen.getByTestId("publicLinkCopy"));
    await flush();

    expect(mockToast).toHaveBeenCalledWith({
      kind: "error",
      title: m.common_feedback_couldnt_copy_link(),
    });
    expect(haptics.success).not.toHaveBeenCalled();
    expect(mockCapture).not.toHaveBeenCalledWith("public_link_copied", expect.anything());
    expect(
      within(screen.getByTestId("publicLinkCopy")).getByTestId("copyFeedbackCheck"),
    ).toHaveStyle({ opacity: 0 });
  });

  it("confirms inline before Update link rotates, and lets the person cancel", () => {
    mockStore.current = onStore();
    renderSheet();

    expect(
      screen.getByText(m.public_links_dialog_as_of({ time: "Oct 8, 2026 at 3:41 PM" })),
    ).toBeTruthy();

    fireEvent.press(screen.getByTestId("publicLinkUpdate"));
    expect(screen.getByText(m.public_links_confirm_update())).toBeTruthy();
    fireEvent.press(screen.getByTestId("publicLinkCancelUpdate"));
    expect(screen.queryByText(m.public_links_confirm_update())).toBeNull();
    expect(mockStore.current.update).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId("publicLinkUpdate"));
    fireEvent.press(screen.getByTestId("publicLinkConfirmUpdate"));
    expect(mockStore.current.update).toHaveBeenCalledTimes(1);
    expect(mockStore.current.setIncludeReplies).not.toHaveBeenCalled();
    expect(screen.queryByText(m.public_links_confirm_update())).toBeNull();
  });

  it("confirms inline before flipping replies, because the link changes", () => {
    mockStore.current = onStore();
    renderSheet();

    expect(screen.getByTestId("publicLinkReplies").props.accessibilityHint).toBe(
      m.public_links_dialog_replies_hint(),
    );

    fireEvent(screen.getByTestId("publicLinkReplies"), "valueChange", false);
    expect(screen.getByText(m.public_links_confirm_replies_off())).toBeTruthy();
    expect(screen.getByTestId("publicLinkReplies").props.value).toBe(false);

    fireEvent(screen.getByTestId("publicLinkReplies"), "valueChange", true);
    expect(screen.queryByText(m.public_links_confirm_replies_off())).toBeNull();

    fireEvent(screen.getByTestId("publicLinkReplies"), "valueChange", false);
    fireEvent.press(screen.getByTestId("publicLinkConfirmUpdate"));
    expect(mockStore.current.setIncludeReplies).toHaveBeenCalledWith(false);
    expect(mockStore.current.update).not.toHaveBeenCalled();
  });

  it("announces each inline confirm to VoiceOver as it appears", () => {
    mockStore.current = onStore();
    renderSheet();

    expect(announce).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId("publicLinkUpdate"));
    expect(announce).toHaveBeenLastCalledWith(m.public_links_confirm_update());

    fireEvent.press(screen.getByTestId("publicLinkCancelUpdate"));
    fireEvent(screen.getByTestId("publicLinkReplies"), "valueChange", false);
    expect(announce).toHaveBeenLastCalledWith(m.public_links_confirm_replies_off());
    expect(announce).toHaveBeenCalledTimes(2);
  });

  it("names someone else's link and counts what changed since", () => {
    mockStore.current = onStore({
      sharerName: "Ana Kim",
      freshness: { tag: "newReplies", count: 3 },
    });
    renderSheet();

    const time = "Oct 8, 2026 at 3:41 PM";

    expect(
      screen.getByText(
        [
          m.public_links_dialog_shared_by({ name: "Ana Kim" }),
          m.public_links_dialog_new_replies({ count: 3, time }),
        ].join(" · "),
      ),
    ).toBeTruthy();
  });

  it("holds Copy and Share while the link is being updated", () => {
    mockStore.current = onStore({ pending: "update" });
    renderSheet();

    expect(screen.getByTestId("publicLinkCopy")).toBeDisabled();
    expect(screen.getByTestId("publicLinkShare")).toBeDisabled();
    expect(screen.getByTestId("publicLinkReplies").props.disabled).toBe(true);
  });

  it("shows a link someone can see but not manage without any actions", () => {
    mockStore.current = onStore({ shareable: false });
    renderSheet();

    expect(screen.getByTestId("publicLinkUrl")).toBeTruthy();
    expect(screen.queryByTestId("publicLinkStop")).toBeNull();
    expect(screen.queryByTestId("publicLinkUpdate")).toBeNull();
    expect(screen.queryByTestId("publicLinkReplies")).toBeNull();
  });
});
