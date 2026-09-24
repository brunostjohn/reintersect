import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import NotificationItem from "./NotificationItem.svelte";

vi.mock("$lib/components/authGuard/context", () => ({
  AUTH_CTX_KEY: Symbol("auth"),
  useAuthContext: () => ({ memberId: "member-1", orgId: "organization-1", userId: "user-1" }),
}));

vi.mock("$lib/components/zero", () => ({ useZero: () => ({ mutate: vi.fn() }) }));

vi.mock("$lib/components/notifications/useNotificationClick", () => ({
  useNotificationClick: () => vi.fn(),
}));

vi.mock("$lib/components/notifications/useNotificationTargetPrefetch.svelte", () => ({
  useNotificationTargetPrefetch: vi.fn(),
}));

vi.mock("$lib/hooks", () => ({ useRowInteractive: () => ({ ready: true }) }));

vi.mock("$lib/pushNotifications", () => ({ closeBrowserNotificationsByIds: vi.fn() }));

const CREATED_AT = Date.parse("2026-09-16T09:00:00.000Z");

const notification = (relevance: number | null, isRead = false) =>
  ({
    id: "notification-1",
    memberId: "member-1",
    subject: "New conversation in Design systems",
    body: "Fabia wants the settings rewrite to land before the mobile shell",
    notificationType: "new-circle-post",
    redirectUrl: null,
    avatar: null,
    data: {},
    relevance,
    isRead,
    isArchived: false,
    isSnoozed: false,
    snoozedUntil: null,
    deliveredAt: [],
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    readAt: null,
    firstSeenAt: null,
    archivedAt: null,
    primaryActionLabel: null,
    primaryActionUrl: null,
    secondaryActionLabel: null,
    secondaryActionUrl: null,
    tags: [],
    deleteKeys: [],
    readKeys: [],
    activeEpisodeGroupId: null,
  }) as never;

const marker = () => screen.queryByText("Touches your work");
const subject = () => screen.getByText("New conversation in Design systems");
const body = () =>
  screen.getByText("Fabia wants the settings rewrite to land before the mobile shell");

afterEach(cleanup);

describe("NotificationItem touches-your-work marker", () => {
  it("shows the marker once the relevance reaches the threshold", () => {
    render(NotificationItem, { notification: notification(0.34) });

    expect(marker()).not.toBeNull();
  });

  it("shows the marker for a comfortably relevant notification", () => {
    render(NotificationItem, { notification: notification(0.82) });

    expect(marker()).not.toBeNull();
  });

  it("hides the marker just below the threshold", () => {
    render(NotificationItem, { notification: notification(0.33) });

    expect(marker()).toBeNull();
  });

  it("hides the marker while the notification has never been scored", () => {
    render(NotificationItem, { notification: notification(null) });

    expect(marker()).toBeNull();
  });

  it("keeps the subject and body beside the marker", () => {
    render(NotificationItem, { notification: notification(0.82) });

    expect(subject()).not.toBeNull();
    expect(body()).not.toBeNull();
  });
});

describe("NotificationItem touches-your-work placement", () => {
  it("puts the marker above the subject instead of inside the body row", () => {
    render(NotificationItem, { notification: notification(0.82) });

    expect(marker()?.nextElementSibling).toBe(subject());
    expect(subject().nextElementSibling).toBe(body());
    expect(body().parentElement).toBe(marker()?.parentElement);
  });

  it("marks an unread row that leads the inbox in the accent hue", () => {
    render(NotificationItem, { notification: notification(0.82) });

    expect(marker()?.className).toContain("text-brand-700");
  });

  it("keeps the marker without the accent once the row is read", () => {
    render(NotificationItem, { notification: notification(0.82, true) });

    expect(marker()?.className).toContain("text-muted-foreground");
    expect(marker()?.className).not.toContain("text-brand");
  });
});
