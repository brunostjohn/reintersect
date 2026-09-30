import type { LinkClick } from "./types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { activeCall, callLinkUrl, keepCallOnLinkClick } from "./callLinks";

const ORIGIN = window.location.origin;

const plainClick = (overrides: Partial<LinkClick> = {}): LinkClick => ({
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  defaultPrevented: false,
  anchor: { href: `${ORIGIN}/circles/launch`, target: "", download: false },
  ...overrides,
});

const releases: Array<() => void> = [];

const inCall = () => {
  const openElsewhere = vi.fn();

  releases.push(activeCall.hold({ openElsewhere }));

  return openElsewhere;
};

const sidebarLink = (href: string) => {
  const nav = document.createElement("nav");
  const link = document.createElement("a");
  const label = document.createElement("span");

  link.href = href;
  label.textContent = "Launch";
  link.append(label);
  nav.append(link);
  nav.addEventListener("click", keepCallOnLinkClick);
  document.body.append(nav);

  return { nav, link, label };
};

const click = (target: Element, init: MouseEventInit = {}) => {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true, ...init });
  const kept: boolean[] = [];

  document.addEventListener(
    "click",
    (settled) => {
      kept.push(settled.defaultPrevented);
      settled.preventDefault();
    },
    { once: true },
  );
  target.dispatchEvent(event);

  return kept[0] ?? false;
};

afterEach(() => {
  for (const release of releases.splice(0)) release();
  document.body.replaceChildren();
});

describe("callLinkUrl", () => {
  it("keeps a plain click on an in-app link", () => {
    expect(callLinkUrl(plainClick(), ORIGIN)?.pathname).toBe("/circles/launch");
  });

  it.each([
    ["the command key", { metaKey: true }],
    ["the control key", { ctrlKey: true }],
    ["the shift key", { shiftKey: true }],
    ["the option key", { altKey: true }],
    ["a middle click", { button: 1 }],
    ["an already handled click", { defaultPrevented: true }],
  ])("leaves %s to the browser", (_case, overrides: Partial<LinkClick>) => {
    expect(callLinkUrl(plainClick(overrides), ORIGIN)).toBeNull();
  });

  it("leaves external, new-window, download and missing links alone", () => {
    const anchor = { href: `${ORIGIN}/circles/launch`, target: "", download: false };

    expect(
      callLinkUrl(plainClick({ anchor: { ...anchor, href: "https://example.com/" } }), ORIGIN),
    ).toBeNull();
    expect(callLinkUrl(plainClick({ anchor: { ...anchor, target: "_blank" } }), ORIGIN)).toBeNull();
    expect(callLinkUrl(plainClick({ anchor: { ...anchor, download: true } }), ORIGIN)).toBeNull();
    expect(
      callLinkUrl(plainClick({ anchor: { ...anchor, href: "mailto:grace@example.com" } }), ORIGIN),
    ).toBeNull();
    expect(callLinkUrl(plainClick({ anchor: null }), ORIGIN)).toBeNull();
  });
});

describe("keepCallOnLinkClick", () => {
  it("lets sidebar links navigate normally when no call is running", () => {
    const { label } = sidebarLink("/circles/launch");

    expect(click(label)).toBe(false);
  });

  it("keeps the call and opens an in-app link elsewhere while a call is running", () => {
    const openElsewhere = inCall();
    const { label } = sidebarLink("/circles/launch?tab=calls#latest");

    expect(click(label)).toBe(true);
    expect(openElsewhere).toHaveBeenCalledOnce();
    expect(openElsewhere.mock.calls[0]?.[0].href).toBe(`${ORIGIN}/circles/launch?tab=calls#latest`);
  });

  it("keeps native modifier clicks during a call", () => {
    const openElsewhere = inCall();
    const { label } = sidebarLink("/circles/launch");

    expect(click(label, { metaKey: true })).toBe(false);
    expect(click(label, { ctrlKey: true })).toBe(false);
    expect(click(label, { shiftKey: true })).toBe(false);
    expect(openElsewhere).not.toHaveBeenCalled();
  });

  it("leaves external links to the browser during a call", () => {
    const openElsewhere = inCall();
    const { label } = sidebarLink("https://example.com/pricing");

    expect(click(label)).toBe(false);
    expect(openElsewhere).not.toHaveBeenCalled();
  });

  it("ignores clicks that are not on a link", () => {
    const openElsewhere = inCall();
    const { nav } = sidebarLink("/circles/launch");

    expect(click(nav)).toBe(false);
    expect(openElsewhere).not.toHaveBeenCalled();
  });

  it("stops keeping the call once the call lets go", () => {
    const openElsewhere = vi.fn();
    const release = activeCall.hold({ openElsewhere });
    const { label } = sidebarLink("/circles/launch");

    release();

    expect(click(label)).toBe(false);
    expect(openElsewhere).not.toHaveBeenCalled();
  });
});
