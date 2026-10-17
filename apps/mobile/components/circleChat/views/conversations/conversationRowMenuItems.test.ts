/// <reference types="jest" />

import type { NativeMenuItem } from "@/components/native/types";
import type { ConversationRowMenuOptions } from "./conversationRowMenuItems";
import { m } from "@reintersect/copy/messages";
import { conversationRowMenuItems, isReceivingNotifications } from "./conversationRowMenuItems";

const noop = () => undefined;

const options = (overrides: Partial<ConversationRowMenuOptions> = {}) => ({
  copyText: "hidden" as const,
  canInvite: false,
  sharePublicly: null,
  notifications: null,
  onCopyText: noop,
  onCopyLink: noop,
  onShare: noop,
  onInvite: noop,
  onToggleNotifications: noop,
  ...overrides,
});

const labels = (items: ReadonlyArray<NativeMenuItem>) =>
  items.map((item) => (item.submenu ?? []).map(({ label }) => label));

describe("conversationRowMenuItems", () => {
  it("offers the link and share items for a conversation that came from the chat", () => {
    expect(labels(conversationRowMenuItems(options()))).toEqual([
      [m.common_actions_copy_link(), m.common_actions_share_conversation()],
    ]);
  });

  it("adds Copy text for a started post and Invite people for admins", () => {
    expect(
      labels(conversationRowMenuItems(options({ copyText: "enabled", canInvite: true }))),
    ).toEqual([
      [
        m.circles_copy_text(),
        m.common_actions_copy_link(),
        m.common_actions_share_conversation(),
        m.common_labels_invite_people(),
      ],
    ]);
  });

  it("puts Share publicly between Share conversation and Invite people", () => {
    const sharePublicly = { label: m.public_links_menu_share(), icon: "globe" as const };

    expect(labels(conversationRowMenuItems(options({ sharePublicly, canInvite: true })))).toEqual([
      [
        m.common_actions_copy_link(),
        m.common_actions_share_conversation(),
        m.public_links_menu_share(),
        m.common_labels_invite_people(),
      ],
    ]);
  });

  it("keeps Copy text disabled for a post with no text", () => {
    const [share] = conversationRowMenuItems(options({ copyText: "disabled" }));

    expect(share?.submenu?.[0]).toMatchObject({ label: m.circles_copy_text(), disabled: true });
  });

  it("puts the notification toggle in its own group once it is known", () => {
    const items = conversationRowMenuItems(
      options({ notifications: { preference: "following", circleMode: "all" } }),
    );

    expect(labels(items)[1]).toEqual([m.circles_post_notifications_turn_off()]);
  });

  it("follows a muted conversation and waits for the circle mode on the default", () => {
    const muted = conversationRowMenuItems(
      options({ notifications: { preference: "muted", circleMode: "all" } }),
    );
    const pending = conversationRowMenuItems(
      options({ notifications: { preference: "default", circleMode: undefined } }),
    );

    expect(muted[1]?.submenu?.[0]?.label).toBe(m.circles_post_notifications_follow());
    expect(pending[1]?.submenu?.[0]?.disabled).toBe(true);
  });

  it("passes whether the viewer is receiving to the toggle", () => {
    const toggles: boolean[] = [];
    const items = conversationRowMenuItems(
      options({
        notifications: { preference: "default", circleMode: "all" },
        onToggleNotifications: (receiving) => toggles.push(receiving),
      }),
    );

    items[1]?.submenu?.[0]?.onPress?.();
    expect(toggles).toEqual([true]);
  });
});

describe("isReceivingNotifications", () => {
  it("follows the explicit preference, then the circle's mode", () => {
    expect(isReceivingNotifications({ preference: "following", circleMode: "relevant" })).toBe(
      true,
    );
    expect(isReceivingNotifications({ preference: "muted", circleMode: "all" })).toBe(false);
    expect(isReceivingNotifications({ preference: "default", circleMode: "all" })).toBe(true);
    expect(isReceivingNotifications({ preference: "default", circleMode: "relevant" })).toBe(false);
  });
});
