/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { NativeMenuItem } from "@/components/native/types";
import type { AccountStatusMenuOptions } from "./types";
import { m } from "@reintersect/copy/messages";
import { describeStatusUntil } from "@/lib/presence/memberStatus";
import { accountStatusMenuItems } from "./accountStatusMenu";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/memberStatus"),
);
jest.mock("@/lib/calendarTime", () => ({ CLOCK_HOUR_OPTIONS: {} }));

const UNTIL = new Date(2026, 9, 13, 18, 30).getTime();

const makeActions = () => ({
  editStatus: jest.fn(),
  clearStatus: jest.fn(),
  chooseOnline: jest.fn(),
  choosePreset: jest.fn(),
  chooseCustom: jest.fn(),
  editProfile: jest.fn(),
});

const build = (overrides: Partial<AccountStatusMenuOptions> = {}) => {
  const actions = makeActions();
  const [status, profile] = accountStatusMenuItems({
    customStatus: null,
    inCall: false,
    override: null,
    actions,
    ...overrides,
  });

  return { actions, status: status?.submenu ?? [], profile: profile?.submenu ?? [] };
};

const labels = (items: ReadonlyArray<NativeMenuItem>) => items.map((item) => item.label);

const availability = (items: ReadonlyArray<NativeMenuItem>) => items.at(-1)?.submenu ?? [];

const choice = (items: ReadonlyArray<NativeMenuItem>, label: string) =>
  availability(items).find((item) => item.label === label);

describe("accountStatusMenuItems", () => {
  it("orders the status row, availability and Edit profile like the web menu", () => {
    const { actions, status, profile } = build();

    expect(labels(status)).toEqual([m.member_status_set(), m.common_status_online()]);
    expect(status[0]?.icon).toBe("smile-plus");
    expect(labels(profile)).toEqual([m.member_profile_edit_menu_item()]);

    status[0]?.onPress?.();
    profile[0]?.onPress?.();
    expect(actions.editStatus).toHaveBeenCalledTimes(1);
    expect(actions.editProfile).toHaveBeenCalledTimes(1);
  });

  it("leads with a passive In a meeting row during a call", () => {
    const { status } = build({ inCall: true });

    expect(status[0]).toEqual({
      label: m.member_status_in_meeting(),
      icon: "calendar-days",
      subtitle: m.member_status_in_call_note(),
      disabled: true,
    });
    expect(labels(status).slice(1)).toEqual([m.member_status_set(), m.common_status_online()]);
  });

  it("keeps the meeting row and an In a meeting status apart during a call", () => {
    const { status } = build({
      inCall: true,
      customStatus: { emoji: "📅", text: m.member_status_preset_meeting(), until: UNTIL },
    });

    expect(new Set(labels(status)).size).toBe(status.length);
  });

  it("shows the current status with when it clears, then Clear status", () => {
    const { actions, status } = build({
      customStatus: { emoji: "🌴", text: "On holiday", until: UNTIL },
    });

    expect(status[0]?.label).toBe("🌴 On holiday");
    expect(status[0]?.subtitle).toBe(describeStatusUntil(UNTIL));
    expect(status[0]?.icon).toBeUndefined();
    expect(status[1]).toMatchObject({ label: m.member_status_clear(), icon: "x" });

    status[0]?.onPress?.();
    status[1]?.onPress?.();
    expect(actions.editStatus).toHaveBeenCalledTimes(1);
    expect(actions.clearStatus).toHaveBeenCalledTimes(1);
  });

  it("falls back to Edit status and an icon for an emoji-only custom emoji status", () => {
    const { status } = build({
      customStatus: { emoji: "custom:emoji-1", text: null, until: null },
    });

    expect(status[0]).toMatchObject({ label: m.member_status_edit(), icon: "smile" });
    expect(status[0]?.subtitle).toBeUndefined();
  });

  it("checks Online when no override is active", () => {
    const { actions, status } = build();
    const online = choice(status, m.common_status_online());

    expect(status.at(-1)).toMatchObject({ label: m.common_status_online(), icon: "circle-dot" });
    expect(status.at(-1)?.subtitle).toBeUndefined();
    expect(online?.checked).toBe(true);
    expect(labels(availability(status))).toEqual([
      m.common_status_online(),
      m.member_status_presence_idle(),
      m.member_status_presence_dnd(),
      m.member_status_presence_invisible(),
    ]);

    online?.onPress?.();
    expect(actions.chooseOnline).toHaveBeenCalledTimes(1);
  });

  it("marks the active override with when it ends", () => {
    const { status } = build({ override: { override: "dnd", until: UNTIL } });

    expect(status.at(-1)).toMatchObject({
      label: m.member_status_presence_dnd(),
      icon: "circle-minus",
      subtitle: describeStatusUntil(UNTIL),
    });
    expect(choice(status, m.common_status_online())?.checked).toBe(false);
    expect(choice(status, m.member_status_presence_dnd())?.subtitle).toBe(
      describeStatusUntil(UNTIL),
    );
    expect(choice(status, m.member_status_presence_idle())?.subtitle).toBeUndefined();
  });

  it("marks an override without an end as Current", () => {
    const { status } = build({ override: { override: "invisible", until: null } });

    expect(status.at(-1)?.subtitle).toBeUndefined();
    expect(choice(status, m.member_status_presence_invisible())?.subtitle).toBe(
      m.member_status_current(),
    );
  });

  it("offers every duration, then Until I turn it off, then Custom under each override", () => {
    const { actions, status } = build();
    const groups = choice(status, m.member_status_presence_idle())?.submenu ?? [];

    expect(groups.every((group) => group.inline === true && group.label === "")).toBe(true);
    expect(groups.map((group) => labels(group.submenu ?? []))).toEqual([
      [
        m.member_status_duration_30m(),
        m.member_status_duration_1h(),
        m.member_status_duration_4h(),
        m.member_status_duration_today(),
        m.member_status_duration_week(),
      ],
      [m.member_status_duration_forever()],
      [m.mobile_status_until_custom()],
    ]);

    groups[0]?.submenu?.[1]?.onPress?.();
    groups[1]?.submenu?.[0]?.onPress?.();
    groups[2]?.submenu?.[0]?.onPress?.();
    expect(actions.choosePreset.mock.calls).toEqual([
      ["idle", "1h"],
      ["idle", "forever"],
    ]);
    expect(actions.chooseCustom).toHaveBeenCalledWith("idle");
  });
});
