import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import CircleAboutPanelPlayground from "./CircleAboutPanelPlayground.svelte";

afterEach(cleanup);

describe("Circle About dismissal", () => {
  it("dismisses the phone drawer with its accessible close button while loading", async () => {
    const { getByRole, queryByRole } = render(CircleAboutPanelPlayground, {
      placement: "drawer",
      state: "loading",
    });

    await fireEvent.click(getByRole("button", { name: m.circle_about_close() }));
    await waitFor(() => expect(queryByRole("button", { name: m.circle_about_close() })).toBeNull());
  });

  it("keeps the desktop panel free of the removed close header", () => {
    const { queryByRole } = render(CircleAboutPanelPlayground, {
      placement: "side",
      state: "loading",
    });

    expect(queryByRole("button", { name: m.circle_about_close() })).toBeNull();
  });
});
