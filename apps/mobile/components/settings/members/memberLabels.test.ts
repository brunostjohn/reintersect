/// <reference types="jest" />

import { m } from "@reintersect/copy/messages";
import { Duration } from "effect";
import {
  inviteExpiryLabel,
  inviteMetaLine,
  isMemberLocked,
  memberFirstName,
  memberMetaLine,
  memberRoleLabel,
  removalBlockedReason,
  roleBlockedReason,
} from "./memberLabels";

const NOW = 1_800_000_000_000;
const HOUR_MS = Duration.toMillis(Duration.hours(1));
const DAY_MS = Duration.toMillis(Duration.days(1));

describe("member labels", () => {
  it("labels owner, admin and everything else as member", () => {
    expect(memberRoleLabel("owner")).toBe(m.common_labels_owner());
    expect(memberRoleLabel("admin")).toBe(m.common_labels_admin());
    expect(memberRoleLabel("member")).toBe(m.common_labels_member());
    expect(memberRoleLabel("guest")).toBe(m.common_labels_member());
  });

  it("locks the owner and yourself, with the web's reasons", () => {
    expect(isMemberLocked({ role: "owner", isMe: false })).toBe(true);
    expect(isMemberLocked({ role: "admin", isMe: true })).toBe(true);
    expect(isMemberLocked({ role: "admin", isMe: false })).toBe(false);

    expect(roleBlockedReason({ role: "owner", isMe: true })).toBe(
      m.settings_workspace_members_role_blocked_owner(),
    );
    expect(roleBlockedReason({ role: "admin", isMe: true })).toBe(
      m.settings_workspace_members_role_blocked_self(),
    );
    expect(roleBlockedReason({ role: "member", isMe: false })).toBeUndefined();

    expect(removalBlockedReason({ role: "owner", isMe: false })).toBe(
      m.settings_workspace_members_remove_blocked_owner(),
    );
    expect(removalBlockedReason({ role: "member", isMe: true })).toBe(
      m.settings_workspace_members_remove_blocked_self(),
    );
    expect(removalBlockedReason({ role: "admin", isMe: false })).toBeUndefined();
  });

  it("joins the role and email on the meta line", () => {
    const member = {
      id: "ada",
      role: "admin",
      user: { email: "ada@example.com", firstName: " Ada ", lastName: "Lovelace" },
    };

    expect(memberMetaLine(member)).toBe(`${m.common_labels_admin()} · ada@example.com`);
    expect(memberFirstName(member)).toBe("Ada");
  });
});

describe("invite labels", () => {
  it("counts down in hours under a day and in days after", () => {
    expect(inviteExpiryLabel(NOW - 1, NOW)).toBe(m.common_status_expired());
    expect(inviteExpiryLabel(NOW + 2.5 * HOUR_MS, NOW)).toBe(
      m.settings_workspace_invite_row_expires_hours({ count: 3 }),
    );
    expect(inviteExpiryLabel(NOW + 1.5 * DAY_MS, NOW)).toBe(
      m.settings_workspace_invite_row_expires_days({ count: 2 }),
    );
  });

  it("shows the role, the inviter and the expiry", () => {
    const expiresAt = NOW + 3 * DAY_MS;

    expect(
      inviteMetaLine(
        {
          id: "invite",
          email: "new@example.com",
          role: null,
          expiresAt,
          user: { firstName: "Bo", lastName: "Chen" },
        },
        NOW,
      ),
    ).toBe(
      [
        m.common_labels_member(),
        m.settings_workspace_invite_row_invited_by({ name: "Bo Chen" }),
        m.settings_workspace_invite_row_expires_days({ count: 3 }),
      ].join(" · "),
    );
    expect(
      inviteMetaLine({ id: "invite", email: "new@example.com", role: "admin", expiresAt }, NOW),
    ).toBe(
      [m.common_labels_admin(), m.settings_workspace_invite_row_expires_days({ count: 3 })].join(
        " · ",
      ),
    );
  });
});
