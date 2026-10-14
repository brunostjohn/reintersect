import { describe, expect, it } from "vitest";
import { activityArrivalOrigin, activitySelectionOpened } from "./activitySelection";

describe("activityArrivalOrigin", () => {
  it.each(["link", "goto", "form"] as const)(
    "counts an in-app %s navigation as a link, even in a reloaded document",
    (routerNavigation) => {
      expect(activityArrivalOrigin({ routerNavigation, documentNavigation: "reload" })).toBe(
        "link",
      );
    },
  );

  it("counts a fresh document load as a link", () => {
    expect(activityArrivalOrigin({ routerNavigation: null, documentNavigation: "navigate" })).toBe(
      "link",
    );
    expect(
      activityArrivalOrigin({ routerNavigation: "enter", documentNavigation: "navigate" }),
    ).toBe("link");
    expect(activityArrivalOrigin({ routerNavigation: null, documentNavigation: undefined })).toBe(
      "link",
    );
  });

  it("treats a reload of the URL Activity wrote as restored, not as a link", () => {
    expect(activityArrivalOrigin({ routerNavigation: null, documentNavigation: "reload" })).toBe(
      "restored",
    );
    expect(activityArrivalOrigin({ routerNavigation: "enter", documentNavigation: "reload" })).toBe(
      "restored",
    );
  });

  it("treats going back or forward to Activity as restored", () => {
    expect(
      activityArrivalOrigin({ routerNavigation: "popstate", documentNavigation: "navigate" }),
    ).toBe("restored");
    expect(
      activityArrivalOrigin({ routerNavigation: null, documentNavigation: "back_forward" }),
    ).toBe("restored");
  });
});

describe("activitySelectionOpened", () => {
  it("opens what the person selected or followed a link to, once the live pane shows it", () => {
    expect(activitySelectionOpened({ origin: "user", live: true })).toBe(true);
    expect(activitySelectionOpened({ origin: "link", live: true })).toBe(true);
  });

  it("doesn't open a row that is passed over before the live pane settles on it", () => {
    expect(activitySelectionOpened({ origin: "user", live: false })).toBe(false);
    expect(activitySelectionOpened({ origin: "link", live: false })).toBe(false);
  });

  it("never opens Activity's own selection or a restored one", () => {
    expect(activitySelectionOpened({ origin: "auto", live: true })).toBe(false);
    expect(activitySelectionOpened({ origin: "restored", live: true })).toBe(false);
  });
});
