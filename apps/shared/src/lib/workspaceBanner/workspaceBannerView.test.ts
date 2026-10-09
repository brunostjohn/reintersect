import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { workspaceBannerView } from "./workspaceBannerView";

const RECAP_URL =
  "https://app.reintersect.com/circles/launch/conversation/post-1/call/call-1/summary?source=share";

const MEMBER = {
  member: true,
  url: RECAP_URL,
  circle: { name: "Launch crew", emoji: "🚀" },
  workspace: null,
} as const;

const pageAt = (query: string) =>
  new URL(`https://shared.reintersect.com/call/rcp4k2m9x7shared${query}`);

const hrefFor = (query: string) =>
  Option.map(
    workspaceBannerView({ surface: "recap", answer: MEMBER, pageUrl: pageAt(query) }),
    ({ href }) => href,
  );

describe("workspace banner view", () => {
  it("shows nothing while the check is loading or after it failed", () => {
    expect(
      workspaceBannerView({ surface: "recap", answer: undefined, pageUrl: pageAt("") }),
    ).toEqual(Option.none());
  });

  it("shows nothing for a guest or someone outside the circle", () => {
    expect(
      workspaceBannerView({ surface: "rsvp", answer: { member: false }, pageUrl: pageAt("") }),
    ).toEqual(Option.none());
  });

  it("links a member to the in-app recap with the circle and any other workspace", () => {
    expect(workspaceBannerView({ surface: "recap", answer: MEMBER, pageUrl: pageAt("") })).toEqual(
      Option.some({ href: RECAP_URL, circle: MEMBER.circle, workspace: null }),
    );
    expect(
      workspaceBannerView({
        surface: "recap",
        answer: { ...MEMBER, workspace: { name: "Northwind" } },
        pageUrl: pageAt(""),
      }),
    ).toEqual(
      Option.some({ href: RECAP_URL, circle: MEMBER.circle, workspace: { name: "Northwind" } }),
    );
  });

  it("keeps the segment, the message or the pane the recap is showing", () => {
    expect(hrefFor("?segment=12")).toEqual(Option.some(`${RECAP_URL}&segment=12`));
    expect(hrefFor("?message=msg-7")).toEqual(Option.some(`${RECAP_URL}&message=msg-7`));
    expect(hrefFor("?pane=chat")).toEqual(Option.some(`${RECAP_URL}&pane=chat`));
    expect(hrefFor("?segment=-3&utm_source=slack")).toEqual(Option.some(RECAP_URL));
  });

  it("links an invite straight to the call's card and drops the invite's own query", () => {
    const callUrl = "https://app.reintersect.com/circles/launch/conversation/post-1?call=call-1";

    expect(
      Option.map(
        workspaceBannerView({
          surface: "rsvp",
          answer: { ...MEMBER, url: callUrl },
          pageUrl: new URL("https://shared.reintersect.com/rsvp/invite-1?choice=going"),
        }),
        ({ href }) => href,
      ),
    ).toEqual(Option.some(callUrl));
  });

  it("links a public link straight to the original and drops the page's own query", () => {
    const originalUrl = "https://app.reintersect.com/circles/launch/conversation/post-1#decision";

    expect(
      Option.map(
        workspaceBannerView({
          surface: "link",
          answer: { ...MEMBER, url: originalUrl },
          pageUrl: new URL("https://shared.reintersect.com/decision/pl-1?segment=12&theme=dark"),
        }),
        ({ href }) => href,
      ),
    ).toEqual(Option.some(originalUrl));
  });
});
