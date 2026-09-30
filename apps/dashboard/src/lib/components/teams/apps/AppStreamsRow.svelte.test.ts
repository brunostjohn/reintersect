import { m } from "@reintersect/copy/messages";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import AppStreamsPlayground from "./AppStreamsPlayground.svelte";

const JOINED_AT = Date.UTC(2026, 0, 1);

afterEach(cleanup);

describe("AppStreamsRow", () => {
  it("reserves its row while the stream query loads", () => {
    const { container } = render(AppStreamsPlayground, {
      frame: "w-full",
      myMembershipCreatedAt: JOINED_AT,
      streams: "loading",
    });

    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows the load failure after the stream query errors", () => {
    const { container } = render(AppStreamsPlayground, {
      frame: "w-full",
      myMembershipCreatedAt: JOINED_AT,
      streams: "error",
    });

    expect(screen.getByText(m.circles_apps_load_failed())).not.toBeNull();
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it("renders nothing after an empty stream query completes", () => {
    const { container } = render(AppStreamsPlayground, {
      frame: "w-full",
      myMembershipCreatedAt: JOINED_AT,
      streams: [],
    });

    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByText(m.circles_apps_load_failed())).toBeNull();
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
  });
});
