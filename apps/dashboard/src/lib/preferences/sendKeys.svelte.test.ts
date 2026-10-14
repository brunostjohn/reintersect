import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SEND_KEY_PREFERENCES,
  SendKeyPreferencesStore,
  sendKeyPreferencesStorageKey,
} from "$lib/preferences/sendKeys.svelte";

const USER_ID = "user_abc";
const OTHER_USER_ID = "user_xyz";

const replayWrites = () => {
  vi.mocked(localStorage.getItem).mockImplementation(
    (key) =>
      [...vi.mocked(localStorage.setItem).mock.calls]
        .reverse()
        .find(([storedKey]) => storedKey === key)?.[1] ?? null,
  );
};

const setPhoneViewport = (matches: boolean) => {
  vi.mocked(window.matchMedia).mockImplementation((query) => ({
    matches,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
};

beforeEach(() => {
  vi.clearAllMocks();
  replayWrites();
  setPhoneViewport(false);
});

describe("SendKeyPreferencesStore", () => {
  it("defaults to Enter for messages and Mod+Enter for replies, preserving shipped behaviour", () => {
    const sendKeys = new SendKeyPreferencesStore(USER_ID);

    expect(sendKeys.messages).toBe("enter");
    expect(sendKeys.replies).toBe("mod-enter");
    expect(DEFAULT_SEND_KEY_PREFERENCES).toEqual({ messages: "enter", replies: "mod-enter" });
  });

  it("persists one surface without disturbing the other", () => {
    const sendKeys = new SendKeyPreferencesStore(USER_ID);

    sendKeys.set("replies", "enter");

    expect(sendKeys.replies).toBe("enter");
    expect(sendKeys.messages).toBe("enter");

    sendKeys.set("messages", "mod-enter");

    expect(sendKeys.messages).toBe("mod-enter");
    expect(sendKeys.replies).toBe("enter");
  });

  it("reloads what it stored under the user's own key", () => {
    new SendKeyPreferencesStore(USER_ID).set("messages", "mod-enter");

    expect(localStorage.setItem).toHaveBeenCalledWith(
      sendKeyPreferencesStorageKey(USER_ID),
      expect.stringContaining("mod-enter"),
    );
    expect(new SendKeyPreferencesStore(USER_ID).messages).toBe("mod-enter");
  });

  it("keeps each user on this browser separate", () => {
    new SendKeyPreferencesStore(USER_ID).set("messages", "mod-enter");

    expect(new SendKeyPreferencesStore(OTHER_USER_ID).messages).toBe("enter");
  });

  it("falls back to the default when storage holds a value of the wrong shape", () => {
    vi.mocked(localStorage.getItem).mockReturnValue(
      JSON.stringify({ messages: "cmd-enter", replies: null }),
    );

    const sendKeys = new SendKeyPreferencesStore(USER_ID);

    expect(sendKeys.messages).toBe("enter");
    expect(sendKeys.replies).toBe("mod-enter");
  });

  it("never sends on Enter on a phone, whatever is stored", () => {
    setPhoneViewport(true);
    const sendKeys = new SendKeyPreferencesStore(USER_ID);

    sendKeys.set("messages", "enter");
    sendKeys.set("replies", "enter");

    expect(sendKeys.messages).toBe("enter");
    expect(sendKeys.messagesSendOnEnter).toBe(false);
    expect(sendKeys.repliesSendOnEnter).toBe(false);
    expect(sendKeys.sendsOnEnter("agentPrompt")).toBe(false);
  });

  it("reports Enter-to-send off a phone only for the surface set to Enter", () => {
    const sendKeys = new SendKeyPreferencesStore(USER_ID);

    expect(sendKeys.messagesSendOnEnter).toBe(true);
    expect(sendKeys.repliesSendOnEnter).toBe(false);

    sendKeys.set("replies", "enter");
    sendKeys.set("messages", "mod-enter");

    expect(sendKeys.messagesSendOnEnter).toBe(false);
    expect(sendKeys.repliesSendOnEnter).toBe(true);
  });

  it("maps each send surface to its own preference", () => {
    const sendKeys = new SendKeyPreferencesStore(USER_ID);

    sendKeys.set("messages", "enter");
    sendKeys.set("replies", "mod-enter");

    expect(sendKeys.sendsOnEnter("messages")).toBe(true);
    expect(sendKeys.sendsOnEnter("comments")).toBe(false);
  });

  it("sends circle chat on Enter by default and follows the messages preference", () => {
    const sendKeys = new SendKeyPreferencesStore(USER_ID);

    expect(sendKeys.sendsOnEnter("circleChat")).toBe(true);

    sendKeys.set("messages", "mod-enter");

    expect(sendKeys.sendsOnEnter("circleChat")).toBe(false);
  });

  it("never sends circle chat on Enter on a phone", () => {
    setPhoneViewport(true);
    const sendKeys = new SendKeyPreferencesStore(USER_ID);

    expect(sendKeys.sendsOnEnter("circleChat")).toBe(false);
  });

  it("sends the agent composer on Enter on desktop, whatever is stored", () => {
    const sendKeys = new SendKeyPreferencesStore(USER_ID);

    sendKeys.set("messages", "mod-enter");
    sendKeys.set("replies", "mod-enter");

    expect(sendKeys.sendsOnEnter("agentPrompt")).toBe(true);
  });

  it("inserts a newline in the agent composer on a phone, whatever is stored", () => {
    setPhoneViewport(true);
    const sendKeys = new SendKeyPreferencesStore(USER_ID);

    sendKeys.set("messages", "mod-enter");
    sendKeys.set("replies", "mod-enter");

    expect(sendKeys.sendsOnEnter("agentPrompt")).toBe(false);
  });
});
