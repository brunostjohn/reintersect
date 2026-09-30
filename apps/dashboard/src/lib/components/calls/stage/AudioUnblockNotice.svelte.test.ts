import { flushSync, mount, unmount } from "svelte";
import { expect, test, vi } from "vitest";
import AudioUnblockNotice from "./AudioUnblockNotice.svelte";

test("turning on audio calls startAudio from the click", async () => {
  const onStartAudio = vi.fn();
  const target = document.createElement("div");
  document.body.append(target);
  const component = mount(AudioUnblockNotice, { target, props: { onStartAudio } });
  flushSync();

  try {
    expect(target.textContent).toContain("Audio is paused by your browser");
    const button = [...target.querySelectorAll("button")].find(
      (candidate) => candidate.textContent?.trim() === "Turn on audio",
    );

    button?.click();
    expect(onStartAudio).toHaveBeenCalledTimes(1);
  } finally {
    await unmount(component);
    target.remove();
  }
});
