import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DecisionPermalinkHarness from "./DecisionPermalink.test.svelte";

const route = $state({
  url: new URL("https://app.reintersect.com/circles/design/conversation/post-1"),
});
const decision = $state({ present: true });

vi.mock("$app/state", () => ({
  get page() {
    return route;
  },
}));

const mounted: Array<ReturnType<typeof mount>> = [];

const mountDecision = () => {
  mounted.push(
    mount(DecisionPermalinkHarness, {
      props: { hasDecision: () => decision.present },
      target: document.body,
    }),
  );
  flushSync();
};

const visit = (hash: string) => {
  route.url = new URL(`https://app.reintersect.com/circles/design/conversation/post-1${hash}`);
  flushSync();
};

const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");

beforeEach(() => {
  scrollIntoView.mockReset().mockImplementation(() => undefined);
  decision.present = true;
  route.url = new URL("https://app.reintersect.com/circles/design/conversation/post-1");
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((harness) => unmount(harness)));
  document.body.innerHTML = "";
});

describe("decision permalinks", () => {
  it("centers the decision when the page opens on its hash", () => {
    visit("#decision-dec-1");
    mountDecision();

    expect(scrollIntoView.mock.calls).toEqual([[{ block: "center" }]]);
  });

  it("waits for the decision to load before scrolling", () => {
    decision.present = false;
    visit("#decision-dec-1");
    mountDecision();

    expect(scrollIntoView).not.toHaveBeenCalled();

    decision.present = true;
    flushSync();

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("scrolls again when the hash names another decision and ignores reply hashes", () => {
    mountDecision();
    visit("#reply-comment-1");

    expect(scrollIntoView).not.toHaveBeenCalled();

    visit("#decision-dec-1");
    visit("#decision-dec-2");

    expect(scrollIntoView).toHaveBeenCalledTimes(2);
  });
});
