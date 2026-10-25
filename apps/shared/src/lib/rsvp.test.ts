import { Option } from "effect";
import { describe, expect, it, vi } from "vitest";
import { answerFromLink, rsvpClosedReason, rsvpTitle } from "./rsvp";

const PAGE = "https://shared.reintersect.com/rsvp/inv4k2m9x7open";

const oneClick = (href: string, open = true) => {
  const submit = vi.fn();
  const strip = vi.fn();

  answerFromLink({ url: new URL(href), open, submit, strip });

  return { submit, strip };
};

describe("answerFromLink", () => {
  it("records the email's answer once, then takes it out of the address", () => {
    const first = oneClick(`${PAGE}?choice=going&utm_source=email`);
    const stripped = first.strip.mock.calls[0]?.[0];

    expect(first.submit).toHaveBeenCalledTimes(1);
    expect(first.submit).toHaveBeenCalledWith("going");
    expect(String(stripped)).toBe(`${PAGE}?utm_source=email`);

    const reload = oneClick(String(stripped));

    expect(reload.submit).not.toHaveBeenCalled();
    expect(reload.strip).not.toHaveBeenCalled();
  });

  it("drops an answer it doesn't know without recording anything", () => {
    const { submit, strip } = oneClick(`${PAGE}?choice=yes`);

    expect(submit).not.toHaveBeenCalled();
    expect(String(strip.mock.calls[0]?.[0])).toBe(PAGE);
  });

  it("never records on a closed invite", () => {
    const { submit, strip } = oneClick(`${PAGE}?choice=maybe`, false);

    expect(submit).not.toHaveBeenCalled();
    expect(strip).toHaveBeenCalledTimes(1);
  });

  it("leaves a plain visit alone", () => {
    const { submit, strip } = oneClick(PAGE);

    expect(submit).not.toHaveBeenCalled();
    expect(strip).not.toHaveBeenCalled();
  });
});

describe("rsvpClosedReason", () => {
  it.each([
    { status: "scheduled", closed: false, reason: Option.none() },
    { status: "scheduled", closed: true, reason: Option.some("cancelled") },
    { status: "live", closed: true, reason: Option.some("live") },
    { status: "ended", closed: true, reason: Option.some("ended") },
    { status: "cancelled", closed: true, reason: Option.some("cancelled") },
  ] as const)("reads a $status call with closed set to $closed", ({ status, closed, reason }) => {
    expect(rsvpClosedReason({ status, closed })).toEqual(reason);
  });
});

describe("rsvpTitle", () => {
  it("uses the call's own title", () => {
    expect(rsvpTitle({ title: "  Launch review  ", workspaceName: "Acme" })).toBe("Launch review");
  });

  it.each([null, "", "   "])(
    "names only the workspace when the call has no title (%j)",
    (title) => {
      expect(rsvpTitle({ title, workspaceName: "Acme" })).toBe("Meeting with Acme");
    },
  );
});
