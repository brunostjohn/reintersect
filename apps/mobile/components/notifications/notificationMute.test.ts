/// <reference types="jest" />

import { m } from "@reintersect/copy/messages";
import { notificationMuteMenuItem } from "./notificationMute";

describe("notificationMuteMenuItem", () => {
  it("offers the circle durations in order, with until-turned-back-on set apart", () => {
    const setMute = jest.fn();
    const item = notificationMuteMenuItem({ muted: false, muteDescription: "", setMute });
    const [timed, indefinite] = item.submenu ?? [];

    expect(item.label).toBe(m.notification_mute_mute());
    expect(timed?.submenu?.map(({ label }) => label)).toEqual([
      m.notification_mute_one_hour(),
      m.notification_mute_eight_hours(),
      m.notification_mute_one_day(),
      m.notification_mute_one_week(),
    ]);
    expect(indefinite?.label).toBe(m.notification_mute_indefinite());

    timed?.submenu?.[1]?.onPress?.();
    indefinite?.onPress?.();

    expect(setMute.mock.calls).toEqual([["eight_hours"], ["indefinite"]]);
  });

  it("unmutes from a muted row and says when the mute ends", () => {
    const setMute = jest.fn();
    const item = notificationMuteMenuItem({
      muted: true,
      muteDescription: m.notification_mute_until_turned_on(),
      setMute,
    });

    expect(item.label).toBe(m.notification_mute_unmute());
    expect(item.subtitle).toBe(m.notification_mute_until_turned_on());

    item.onPress?.();

    expect(setMute).toHaveBeenCalledWith(null);
  });
});
