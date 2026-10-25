import { expect, waitFor } from "storybook/test";

export const PLAY_WAIT = { timeout: 2000 };

const SHOWN = { opacityProperty: true, visibilityProperty: true };

export const waitUntilShown = async (
  find: () => Element | null | undefined,
  options = PLAY_WAIT,
) => {
  await waitFor(() => expect(find()?.checkVisibility(SHOWN) ?? false).toBe(true), options);
  await expect(find()).toBeVisible();
};
