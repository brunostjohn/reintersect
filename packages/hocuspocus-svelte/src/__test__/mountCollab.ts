import type { CollabHarnessProps } from "./types.ts";
import { flushSync, mount, unmount } from "svelte";
import CollabHarness from "./CollabHarness.svelte";

const mounted = new Set<() => Promise<void>>();

export const mountCollab = (props: CollabHarnessProps) => {
  const target = document.body.appendChild(document.createElement("div"));
  const harness = mount(CollabHarness, { props, target });
  const dispose = async () => {
    mounted.delete(dispose);
    await unmount(harness);
    target.remove();
  };

  mounted.add(dispose);
  flushSync();

  return dispose;
};

export const unmountAll = () => Promise.all([...mounted].map((dispose) => dispose()));
