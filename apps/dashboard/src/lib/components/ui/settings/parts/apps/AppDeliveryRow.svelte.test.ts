import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import AppDeliveryRow from "./AppDeliveryRow.svelte";
import { STORY_DELIVERIES } from "./storyApps";

afterEach(cleanup);

const [timedOut, retrying, dead] = STORY_DELIVERIES.deliveries;

describe("AppDeliveryRow", () => {
  it("replays a dead event when asked", async () => {
    const onReplay = vi.fn();

    if (dead === undefined) throw new Error("missing fixture");

    render(AppDeliveryRow, {
      props: { delivery: dead, versionNumber: 3, canReplay: true, replaying: false, onReplay },
    });

    expect(screen.getByText("Couldn't reach the endpoint · 20 attempts")).toBeDefined();
    await fireEvent.click(screen.getByRole("button", { name: "Replay app.installed" }));
    expect(onReplay).toHaveBeenCalledWith(dead);
  });

  it("explains failed and retrying deliveries without offering replay", () => {
    if (timedOut === undefined || retrying === undefined) throw new Error("missing fixtures");

    render(AppDeliveryRow, {
      props: { delivery: timedOut, canReplay: true, replaying: false, onReplay: vi.fn() },
    });
    render(AppDeliveryRow, {
      props: { delivery: retrying, canReplay: true, replaying: false, onReplay: vi.fn() },
    });

    expect(screen.getByText(/^Timed out · 5,?000 ms$/)).toBeDefined();
    expect(
      screen.getByText(/The endpoint returned an error · HTTP 502 · 410 ms · 3 attempts/),
    ).toBeDefined();
    expect(screen.queryByRole("button", { name: /Replay/ })).toBeNull();
  });
});
