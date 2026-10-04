import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetViewerOpenedFrom } from "./openedFrom";

const { page, replaceState } = vi.hoisted(() => ({
  page: { url: new URL("https://share.reintersect.test/"), state: {} },
  replaceState: vi.fn(),
}));

vi.mock("$app/state", () => ({ page }));

vi.mock("$app/navigation", () => ({ replaceState }));

const VIEW = "https://share.reintersect.test/connect/conn_1/key_1/c/post_1";

afterEach(() => {
  replaceState.mockReset();
});

describe("forgetViewerOpenedFrom", () => {
  it("drops the Slack card marker so a reload or a forward is not another Slack open", () => {
    page.url = new URL(`${VIEW}?from=slack_card#reply-r1`);

    forgetViewerOpenedFrom();

    expect(replaceState).toHaveBeenCalledExactlyOnceWith(new URL(`${VIEW}#reply-r1`), page.state);
  });

  it("leaves an address without the marker alone", () => {
    page.url = new URL(`${VIEW}?reply=r1`);

    forgetViewerOpenedFrom();

    expect(replaceState).not.toHaveBeenCalled();
  });
});
