import type { Attachment } from "svelte/attachments";
import { Array, Option } from "effect";
import { expect, waitFor } from "storybook/test";

export const STORY_UPGRADE_EVENT = "block-ui-story-upgrade";

const GEOMETRY_SELECTOR = [
  "[data-type]",
  "button",
  "a",
  "input:not([type=hidden])",
  "[role=tab]",
  "[data-date-field-input]",
  "[data-segment]",
  "[data-block-label]",
].join(", ");

export const onStoryUpgrade =
  (upgrade: () => void): Attachment<HTMLElement> =>
  (element) => {
    element.addEventListener(STORY_UPGRADE_EVENT, upgrade);

    return () => element.removeEventListener(STORY_UPGRADE_EVENT, upgrade);
  };

export const controlBoxes = (root: Element) => {
  const base = root.getBoundingClientRect();

  return Array.filterMap(
    Array.fromIterable(root.querySelectorAll(GEOMETRY_SELECTOR)),
    (element) => {
      const box = element.getBoundingClientRect();
      const type = element instanceof HTMLElement ? (element.dataset.type ?? "") : "";
      const x = Math.round(box.x - base.x);
      const y = Math.round(box.y - base.y);

      if (box.width === 0 && box.height === 0) return Option.none();

      return Option.some(
        `${element.tagName}${type} ${x},${y} ${Math.round(box.width)}x${Math.round(box.height)}`,
      );
    },
  );
};

export const nextFrames = (count: number): Promise<void> =>
  count <= 0
    ? Promise.resolve()
    : new Promise((resolve) => requestAnimationFrame(() => resolve(nextFrames(count - 1))));

export const upgradeInPlace = async (host: Element) => {
  host.dispatchEvent(new CustomEvent(STORY_UPGRADE_EVENT));
  await waitFor(() => expect(host.getAttribute("data-story-live")).toBe("true"));
  await nextFrames(2);
};

export const storyHost = async (canvasElement: HTMLElement, selector: string) => {
  await waitFor(() => expect(canvasElement.querySelector(selector)).not.toBeNull());
  await nextFrames(2);

  return Option.getOrThrow(Option.fromNullable(canvasElement.querySelector(selector)));
};

export const upgradeKeepsGeometry = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  const host = await storyHost(canvasElement, "[data-story-live]");
  const before = controlBoxes(host);

  await upgradeInPlace(host);
  await expect(controlBoxes(host)).toEqual(before);
};
