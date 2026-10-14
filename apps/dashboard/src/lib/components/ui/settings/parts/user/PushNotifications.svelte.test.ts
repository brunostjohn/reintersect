import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import PushNotifications from "./PushNotifications.svelte";

const { push } = vi.hoisted(() => ({
  push: {
    isDesktop: false,
    capability: "supported" as string,
    permission: "default" as string,
    operation: "idle" as string,
    error: undefined as string | undefined,
    isPending: false,
    isSubscribed: false,
    enable: vi.fn(),
    disable: vi.fn(),
    retry: vi.fn(),
  },
}));

vi.mock("$lib/pushNotifications", () => ({ usePushNotifications: () => push }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  Object.assign(push, {
    isDesktop: false,
    capability: "supported",
    permission: "default",
    operation: "idle",
    error: undefined,
    isPending: false,
    isSubscribed: false,
  });
});

describe("push notification row", () => {
  it("turns notifications on with the switch", async () => {
    render(PushNotifications);

    await fireEvent.click(screen.getByRole("switch"));

    expect(push.enable).toHaveBeenCalledOnce();
    expect(screen.getByText("Off. Turn on to hear about new activity here.")).toBeDefined();
  });

  it("turns notifications off when this browser is subscribed", async () => {
    push.isSubscribed = true;
    render(PushNotifications);

    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
    await fireEvent.click(screen.getByRole("switch"));

    expect(push.disable).toHaveBeenCalledOnce();
  });

  it("holds the switch in place without a pending label while enabling", () => {
    push.isPending = true;
    push.operation = "enabling";
    render(PushNotifications);

    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("switch").hasAttribute("disabled")).toBe(true);
    expect(screen.queryByText(/working/i)).toBeNull();
  });

  it("explains a blocked permission and checks again instead of offering a switch", async () => {
    push.permission = "denied";
    render(PushNotifications);

    expect(screen.queryByRole("switch")).toBeNull();
    await fireEvent.click(screen.getByRole("button", { name: "Check again" }));

    expect(push.retry).toHaveBeenCalledOnce();
  });

  it("tells desktop app users notifications come from the app", () => {
    push.isDesktop = true;
    push.capability = "unsupported";
    render(PushNotifications);

    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByText("The desktop app sends notifications on this computer.")).toBeDefined();
  });

  it("hides the control in browsers that cannot notify", () => {
    push.capability = "unsupported";
    render(PushNotifications);

    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
