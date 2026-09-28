import { flushSync } from "svelte";
import { expect, it, vi } from "vitest";
import { plainTextDoc } from "./plainTextDoc";
import { usePromptFromUrl } from "./usePromptFromUrl.svelte";

const pageState = $state({ url: new URL("https://app.reintersect.com/agents") });

vi.mock("$app/state", () => ({
  page: {
    get url() {
      return pageState.url;
    },
  },
}));

it("waits for the editor after provider connection, prefills once per new session, and keeps user edits", () => {
  pageState.url = new URL(
    "https://app.reintersect.com/agents?prompt=Set+up+reintersect.toml+for+reintersect%2Freintersect",
  );
  const state = $state({
    attached: false,
    blank: true,
    session: "first",
    conversation: undefined as string | undefined,
  });
  const setContent = vi.fn();
  const focus = vi.fn();
  const cleanup = $effect.root(() =>
    usePromptFromUrl({
      controller: {
        get isAttached() {
          return state.attached;
        },
        get isBlank() {
          return state.blank;
        },
        setContent,
        focus,
      },
      sessionId: () => state.session,
      conversationId: () => state.conversation,
    }),
  );

  flushSync();
  expect(setContent).not.toHaveBeenCalled();
  state.attached = true;
  flushSync();
  expect(setContent).toHaveBeenCalledExactlyOnceWith(
    plainTextDoc("Set up reintersect.toml for reintersect/reintersect"),
  );
  expect(focus).toHaveBeenCalledWith("end");

  state.attached = false;
  flushSync();
  state.attached = true;
  flushSync();
  expect(setContent).toHaveBeenCalledTimes(1);

  state.session = "second";
  state.blank = false;
  flushSync();
  expect(setContent).toHaveBeenCalledTimes(1);

  state.session = "third";
  state.blank = true;
  flushSync();
  expect(setContent).toHaveBeenCalledTimes(2);

  state.session = "existing";
  state.conversation = "existing";
  flushSync();
  expect(setContent).toHaveBeenCalledTimes(2);
  cleanup();
});
