import { afterEach, describe, expect, it, vi } from "vitest";
import {
  memberPillDismissalKey,
  rememberMemberPillDismissed,
  wasMemberPillDismissed,
} from "./memberPillDismissal";

const TOKEN = "rcp4k2m9x7sharedrcp4k2m9x7sharedrcp4k2m9x7s";

const RECAP_KEY = memberPillDismissalKey({ surface: "recap", token: TOKEN });

const sessionStore = () => {
  const items = new Map<string, string>();

  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
  };
};

const blockedStore = {
  getItem: () => {
    throw new DOMException("The operation is insecure.", "SecurityError");
  },
  setItem: () => {
    throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("member pill dismissal", () => {
  it("remembers a dismissal for that link only", () => {
    vi.stubGlobal("sessionStorage", sessionStore());

    expect(wasMemberPillDismissed(RECAP_KEY)).toBe(false);

    rememberMemberPillDismissed(RECAP_KEY);

    expect(wasMemberPillDismissed(RECAP_KEY)).toBe(true);
    expect(wasMemberPillDismissed(memberPillDismissalKey({ surface: "rsvp", token: TOKEN }))).toBe(
      false,
    );
    expect(
      wasMemberPillDismissed(memberPillDismissalKey({ surface: "recap", token: "another-token" })),
    ).toBe(false);
  });

  it("shows the pill and never throws when the browser blocks session storage", () => {
    vi.stubGlobal("sessionStorage", blockedStore);

    expect(() => rememberMemberPillDismissed(RECAP_KEY)).not.toThrow();
    expect(wasMemberPillDismissed(RECAP_KEY)).toBe(false);
  });

  it("shows the pill where there is no session storage, like the server render", () => {
    vi.stubGlobal("sessionStorage", undefined);

    expect(wasMemberPillDismissed(RECAP_KEY)).toBe(false);
    expect(() => rememberMemberPillDismissed(RECAP_KEY)).not.toThrow();
  });
});
