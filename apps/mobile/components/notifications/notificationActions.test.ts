/// <reference types="jest" />

import type { Notification, NotificationActions } from "./types";
import { renderHook } from "@testing-library/react-native";
import { Archive, ArchiveRestore, BellMinus } from "lucide-react-native";
import { captureMobileEvent } from "@/lib/analytics";
import { runMutation } from "@/lib/runMutation";
import {
  notificationMenuItems,
  notificationSwipeActions,
  READ_SWIPE_COLOR,
  useNotificationActions,
} from "./notificationActions";

const mockPush = jest.fn();
const mockMutate = jest.fn((mutation: unknown) => mutation);
const mockRouter = { push: mockPush };
const mockZero = { mutate: mockMutate };

jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("@reintersect/database/zero/react", () => ({
  useZero: () => mockZero,
}));
jest.mock("@reintersect/zero", () => ({
  mutators: {
    notifications: {
      changeArchivedStatus: (args: unknown) => ({ archived: args }),
      changeReadStatus: (args: unknown) => ({ read: args }),
    },
  },
}));
jest.mock("@reintersect/effect/schema", () => ({
  normalizeNotificationType: (value: unknown) => (value === "new-circle-post" ? value : "unknown"),
}));
jest.mock("@/lib/runMutation", () => ({ runMutation: jest.fn() }));
jest.mock("@/lib/analytics", () => ({ captureMobileEvent: jest.fn() }));
jest.mock("@/lib/systemColors", () => ({ SYSTEM_ORANGE: "orange" }));
jest.mock("@/lib/routes", () => ({
  redirectUrlToRoute: (url: string | null) => (url === null ? null : "/conversation/post-a"),
}));

const notification = (overrides: Partial<Notification> = {}) =>
  ({
    createdAt: 0,
    id: "notification-a",
    isArchived: false,
    isRead: false,
    isSnoozed: false,
    notificationType: "new-circle-post",
    redirectUrl: "https://app.reintersect.com/circles/frens",
    ...overrides,
  }) as Notification;

const actions: NotificationActions = {
  open: jest.fn(),
  setArchived: jest.fn(),
  setRead: jest.fn(),
};

afterEach(() => jest.clearAllMocks());

describe("notificationMenuItems", () => {
  it("offers read and archive toggles without a duplicate Open item", () => {
    expect(notificationMenuItems(notification(), actions).map(({ label }) => label)).toEqual([
      "Mark as read",
      "Archive",
    ]);
    expect(
      notificationMenuItems(notification({ isRead: true }), actions).map(({ label }) => label),
    ).toEqual(["Mark as unread", "Archive"]);
  });

  it("only offers Unarchive for an archived notification", () => {
    expect(
      notificationMenuItems(notification({ isArchived: true }), actions).map(({ label }) => label),
    ).toEqual(["Unarchive"]);
  });
});

describe("notificationSwipeActions", () => {
  it("toggles read from the leading edge in grey and archives from the trailing edge", () => {
    const { leading, trailing } = notificationSwipeActions({
      actions,
      notification: notification(),
    });

    expect(leading).toMatchObject({ color: READ_SWIPE_COLOR, icon: BellMinus });
    expect(trailing).toMatchObject({ color: "orange", icon: Archive });

    leading?.onTrigger();
    trailing?.onTrigger();

    expect(actions.setRead).toHaveBeenCalledWith(
      expect.objectContaining({ id: "notification-a" }),
      true,
    );
    expect(actions.setArchived).toHaveBeenCalledWith(
      expect.objectContaining({ id: "notification-a" }),
      true,
    );
  });

  it("hides the read toggle on archived rows", () => {
    const { leading, trailing } = notificationSwipeActions({
      actions,
      notification: notification({ isArchived: true, isRead: true }),
    });

    expect(leading).toBeUndefined();
    expect(trailing).toMatchObject({ icon: ArchiveRestore });
  });
});

describe("useNotificationActions", () => {
  it("keeps one actions object across renders so inbox rows can skip re-rendering", () => {
    const { result, rerender } = renderHook(() => useNotificationActions());
    const first = result.current;

    rerender({});

    expect(result.current).toBe(first);
  });

  it("marks an unread notification read, opens it and records the open", () => {
    const { result } = renderHook(() => useNotificationActions());

    result.current.open(notification());

    expect(jest.mocked(runMutation)).toHaveBeenCalledWith(
      { read: { id: "notification-a", isRead: true } },
      { silent: true },
    );
    expect(mockPush).toHaveBeenCalledWith("/conversation/post-a");
    expect(jest.mocked(captureMobileEvent)).toHaveBeenCalledWith("notification_opened", {
      channel: "notification_center",
      notification_id: "notification-a",
      notification_type: "new-circle-post",
    });
  });

  it("does not navigate or record when the notification has no target", () => {
    const { result } = renderHook(() => useNotificationActions());

    result.current.open(notification({ isRead: true, redirectUrl: null }));

    expect(jest.mocked(runMutation)).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
    expect(jest.mocked(captureMobileEvent)).not.toHaveBeenCalled();
  });

  it("records the normalised notification type, not the raw value", () => {
    const { result } = renderHook(() => useNotificationActions());

    result.current.open(notification({ isRead: true, notificationType: "made-up" }));

    expect(jest.mocked(captureMobileEvent)).toHaveBeenCalledWith(
      "notification_opened",
      expect.objectContaining({ notification_type: "unknown" }),
    );
  });
});
