import { flushSync, mount, unmount } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import EndCallDialog from "./EndCallDialog.svelte";

const cleanups: (() => Promise<void>)[] = [];

const render = (pending: boolean) => {
  const onConfirm = vi.fn();
  const target = document.createElement("div");
  document.body.append(target);
  const component = mount(EndCallDialog, { target, props: { open: true, pending, onConfirm } });
  flushSync();

  cleanups.push(async () => {
    await unmount(component);
    target.remove();
  });

  return onConfirm;
};

const dialogButton = (label: string) =>
  vi.waitFor(() => {
    const found = [...document.body.querySelectorAll<HTMLButtonElement>("button")].find(
      (node) => node.textContent?.trim() === label,
    );

    if (found === undefined) throw new Error(`No ${label} button yet`);

    return found;
  });

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

test("disables End for everyone and Cancel while the call ends", async () => {
  const onConfirm = render(true);
  const end = await dialogButton("End for everyone");
  const cancel = await dialogButton("Cancel");

  expect(end.disabled).toBe(true);
  expect(end.getAttribute("aria-busy")).toBe("true");
  expect(end.querySelector(".animate-spin")).not.toBeNull();
  expect(end.className).not.toContain("disabled:opacity-100");
  expect(cancel.disabled).toBe(true);

  end.click();
  expect(onConfirm).not.toHaveBeenCalled();
});

test("ends the call from an enabled button before anything is pending", async () => {
  const onConfirm = render(false);
  const end = await dialogButton("End for everyone");

  expect(end.disabled).toBe(false);
  expect(end.hasAttribute("aria-busy")).toBe(false);
  expect(end.querySelector(".animate-spin")).toBeNull();

  end.click();
  expect(onConfirm).toHaveBeenCalledTimes(1);
});
