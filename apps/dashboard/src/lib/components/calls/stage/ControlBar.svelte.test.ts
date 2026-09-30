import type { ComponentProps } from "svelte";
import type { CallEndControl } from "$lib/components/calls/types";
import { flushSync, mount, unmount } from "svelte";
import { expect, test, vi } from "vitest";
import { STORY_DEVICES } from "$lib/components/calls/stories/fixtures";
import ControlBar from "./ControlBar.test.svelte";

type ControlBarProps = ComponentProps<typeof ControlBar>;

const LEAVE_ONLY: CallEndControl = { offered: false, primary: false, alone: false, pending: false };
const HOST: CallEndControl = { ...LEAVE_ONLY, offered: true };
const LAST_MEMBER: CallEndControl = { ...HOST, primary: true };

const baseProps = (overrides: Partial<ControlBarProps> = {}): ControlBarProps => ({
  local: {
    identity: "member:self",
    micEnabled: true,
    camEnabled: false,
    screenShareEnabled: false,
    isSpeaking: false,
    noiseFilter: "on",
  },
  devices: STORY_DEVICES,
  capabilities: { screenShare: true, speakerSelect: true, noiseFilter: true },
  end: LEAVE_ONLY,
  viewer: "member",
  panelOpen: false,
  onToggleMic: vi.fn(),
  onToggleCamera: vi.fn(),
  onToggleScreenShare: vi.fn(),
  onTogglePanel: vi.fn(),
  onOpenPeople: vi.fn(),
  onSwitchDevice: vi.fn(),
  onNoiseFilter: vi.fn(),
  onLeave: vi.fn(),
  onEnd: vi.fn(),
  ...overrides,
});

const render = async (
  props: ControlBarProps,
  check: (target: HTMLElement) => void | Promise<void>,
) => {
  const target = document.createElement("div");
  document.body.append(target);
  const component = mount(ControlBar, { target, props });
  flushSync();

  try {
    await check(target);
  } finally {
    await unmount(component);
    target.remove();
  }
};

const button = (target: HTMLElement, label: string) =>
  target.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

const sheetRow = (label: string) =>
  vi.waitFor(() => {
    const row = [...document.body.querySelectorAll<HTMLButtonElement>("button")].find((node) =>
      node.textContent?.trim().startsWith(label),
    );

    expect(row).toBeDefined();

    return row;
  });

test("reflects media state through aria-pressed and toggles", async () => {
  const props = baseProps();

  await render(props, (target) => {
    expect(button(target, "Microphone")?.getAttribute("aria-pressed")).toBe("true");
    expect(button(target, "Camera")?.getAttribute("aria-pressed")).toBe("false");
    expect(button(target, "Chat and people")?.getAttribute("aria-pressed")).toBe("false");

    button(target, "Microphone")?.click();
    button(target, "Camera")?.click();
    expect(props.onToggleMic).toHaveBeenCalledTimes(1);
    expect(props.onToggleCamera).toHaveBeenCalledTimes(1);
  });
});

test("hides screen sharing without the capability", async () => {
  await render(baseProps(), (target) => {
    expect(button(target, "Share screen")).not.toBeNull();
  });

  await render(
    baseProps({ capabilities: { screenShare: false, speakerSelect: false, noiseFilter: false } }),
    (target) => {
      expect(button(target, "Share screen")).toBeNull();
    },
  );
});

test("leaves directly from the red segment and opens the menu from its chevron", async () => {
  const host = baseProps({ end: HOST });

  await render(host, (target) => {
    const leave = button(target, "Leave the call");
    const options = button(target, "Leave options");

    leave?.click();
    expect(host.onLeave).toHaveBeenCalledTimes(1);
    expect(leave?.hasAttribute("aria-haspopup")).toBe(false);
    expect(options?.getAttribute("aria-haspopup")).toBe("menu");
    expect(leave?.compareDocumentPosition(options as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    options?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
    flushSync();
    expect(options?.getAttribute("aria-expanded")).toBe("true");
    expect(document.body.textContent).toContain("End for everyone");
  });
});

test("keeps the phone leave control a single circle", async () => {
  const guest = baseProps({ phone: true });

  await render(guest, (target) => {
    button(target, "Leave the call")?.click();
    expect(guest.onLeave).toHaveBeenCalledTimes(1);
    expect(button(target, "Leave options")).toBeNull();
  });

  const host = baseProps({ phone: true, end: HOST });

  await render(host, (target) => {
    const leave = button(target, "Leave the call");

    leave?.click();
    expect(host.onLeave).not.toHaveBeenCalled();
    expect(leave?.getAttribute("aria-haspopup")).toBe("dialog");
  });
});

test("splits mic and camera into device pills on desktop and marks them off", async () => {
  await render(baseProps(), (target) => {
    expect(button(target, "Microphone settings")).not.toBeNull();
    expect(button(target, "Camera settings")).not.toBeNull();
    expect(button(target, "More")).toBeNull();
    expect(button(target, "Microphone")?.hasAttribute("data-off")).toBe(false);
    expect(button(target, "Camera")?.dataset.off).toBe("true");
  });
});

test("puts each device chevron after its icon segment", async () => {
  await render(baseProps(), (target) => {
    const pairs = [
      ["Microphone", "Microphone settings"],
      ["Camera", "Camera settings"],
    ] as const;

    for (const [icon, chevron] of pairs) {
      const iconButton = button(target, icon);
      const chevronButton = button(target, chevron);

      expect(iconButton?.parentElement).toBe(chevronButton?.parentElement);
      expect(iconButton?.nextElementSibling).toBe(chevronButton);
    }
  });
});

test("keeps the compact tray with an overflow menu on phones", async () => {
  const props = baseProps({ phone: true });

  await render(props, (target) => {
    expect(button(target, "More")).not.toBeNull();
    expect(button(target, "Microphone settings")).toBeNull();
    expect(button(target, "Share screen")).toBeNull();

    button(target, "Chat and people")?.click();
    expect(props.onTogglePanel).toHaveBeenCalledTimes(1);
  });
});

test("makes End the red segment for the last member and moves Leave under the chevron", async () => {
  const alone = baseProps({ end: { ...LAST_MEMBER, alone: true } });

  await render(alone, (target) => {
    const end = button(target, "End the call");

    expect(end?.textContent).toContain("End call");
    end?.click();
    expect(alone.onEnd).toHaveBeenCalledTimes(1);
    expect(alone.onLeave).not.toHaveBeenCalled();

    const options = button(target, "Leave options");

    options?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
    flushSync();
    expect(document.body.textContent).toContain("Keeps the room open for 5 minutes");
  });

  await render(baseProps({ end: LAST_MEMBER }), (target) => {
    expect(button(target, "End the call for everyone")?.textContent).toContain("End for everyone");
    expect(button(target, "Leave the call")).toBeNull();
  });
});

test("disables the End segment and shows a spinner while the call ends", async () => {
  await render(baseProps({ end: { ...LAST_MEMBER, pending: true } }), (target) => {
    const end = button(target, "End the call for everyone");

    expect(end?.disabled).toBe(true);
    expect(end?.getAttribute("aria-busy")).toBe("true");
    expect(end?.querySelector(".animate-spin")).not.toBeNull();
    expect(end?.className).not.toContain("disabled:opacity-100");
    expect(button(target, "Leave options")?.disabled).toBe(true);
  });
});

test("swaps the phone leave circle for End and moves Leave into the more menu", async () => {
  const props = baseProps({ phone: true, end: LAST_MEMBER });

  await render(props, async (target) => {
    const end = button(target, "End the call for everyone");

    end?.click();
    expect(props.onEnd).toHaveBeenCalledTimes(1);
    expect(end?.hasAttribute("aria-haspopup")).toBe(false);
    expect(button(target, "Leave the call")).toBeNull();

    button(target, "More")?.click();
    flushSync();
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain("Keeps the room open for 5 minutes");
    });
  });
});

test("closes the phone more sheet and then runs the chosen action", async () => {
  const props = baseProps({ phone: true, end: HOST });

  await render(props, async (target) => {
    button(target, "More")?.click();
    flushSync();
    (await sheetRow("People"))?.click();
    flushSync();

    await vi.waitFor(() => expect(props.onOpenPeople).toHaveBeenCalledTimes(1));
    expect(document.body.textContent).not.toContain("Flip camera");
  });
});

test("opens the phone leave options as a sheet with End for everyone", async () => {
  const props = baseProps({ phone: true, end: HOST });

  await render(props, async (target) => {
    button(target, "Leave the call")?.click();
    flushSync();
    (await sheetRow("End for everyone"))?.click();
    flushSync();

    await vi.waitFor(() => expect(props.onEnd).toHaveBeenCalledTimes(1));
    expect(props.onLeave).not.toHaveBeenCalled();
  });
});
