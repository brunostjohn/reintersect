/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { MemberProfileView } from "./types";
import { profileBannerTints } from "@reintersect/effect/schema";
import { API_URL } from "@/lib/constants";
import {
  memberBannerUri,
  profileContactRows,
  profileLinkViews,
  profileTint,
  sharedEmail,
} from "./memberProfile";

jest.mock("@reintersect/effect/schema", () => ({
  ...jest.requireActual("../../../../packages/effect/src/schema/memberProfile"),
  ...jest.requireActual("../../../../packages/effect/src/schema/memberProfileTint"),
}));

const NEUTRAL = "#71717a";

const profile = (overrides: Partial<MemberProfileView> = {}): MemberProfileView => ({
  bio: null,
  bannerImage: null,
  bannerAccent: null,
  links: [],
  phone: null,
  email: null,
  shareEmail: false,
  ...overrides,
});

describe("profileTint", () => {
  it("tints the card from the banner accent in the viewer's scheme", () => {
    const tints = profileBannerTints("#2563eb");

    expect(profileTint("#2563eb", "light")).toStrictEqual({ accent: "#2563eb", tint: tints.light });
    expect(profileTint("#2563eb", "dark")).toStrictEqual({ accent: "#2563eb", tint: tints.dark });
  });

  it("falls back to the neutral accent when there is none or it is malformed", () => {
    const neutral = profileBannerTints(NEUTRAL);

    expect(profileTint(null, "light")).toStrictEqual({ accent: NEUTRAL, tint: neutral.light });
    expect(profileTint("blue", "dark")).toStrictEqual({ accent: NEUTRAL, tint: neutral.dark });
  });

  it("only ever hands out six-digit hex tints, so a transparent stop can be appended", () => {
    expect(profileTint("#16a34a", "light").tint).toMatch(/^#[\da-f]{6}$/u);
    expect(profileTint("#16a34a", "dark").tint).toMatch(/^#[\da-f]{6}$/u);
  });
});

describe("profileLinkViews", () => {
  it("detects the kind of each link and labels it like the web card", () => {
    expect(
      profileLinkViews([
        "https://github.com/ada/engine",
        "https://www.linkedin.com/in/ada-lovelace",
        "https://twitter.com/ada",
        "https://x.com/grace",
        "https://ada.dev/notes/",
      ]),
    ).toStrictEqual([
      { url: "https://github.com/ada/engine", kind: "github", label: "ada/engine" },
      {
        url: "https://www.linkedin.com/in/ada-lovelace",
        kind: "linkedin",
        label: "ada-lovelace",
      },
      { url: "https://twitter.com/ada", kind: "x", label: "@ada" },
      { url: "https://x.com/grace", kind: "x", label: "@grace" },
      { url: "https://ada.dev/notes/", kind: "website", label: "ada.dev/notes" },
    ]);
  });

  it("treats anything that isn't a web address as a website chip", () => {
    expect(profileLinkViews(["mailto:ada@example.com"])).toStrictEqual([
      { url: "mailto:ada@example.com", kind: "website", label: "mailto:ada@example.com" },
    ]);
  });
});

describe("sharedEmail", () => {
  it("shows an email only when the member chose to share it", () => {
    expect(sharedEmail(profile({ email: "ada@example.com", shareEmail: true }))).toBe(
      "ada@example.com",
    );
    expect(sharedEmail(profile({ email: "ada@example.com", shareEmail: false }))).toBeNull();
    expect(sharedEmail(profile({ email: null, shareEmail: true }))).toBeNull();
  });

  it("shows nothing for someone whose profile is hidden from this workspace", () => {
    expect(sharedEmail(null)).toBeNull();
  });
});

describe("profileContactRows", () => {
  it("lists email before phone with the links that open them", () => {
    expect(profileContactRows({ email: "ada@example.com", phone: "+44 20 7946 0958" })).toEqual([
      { kind: "email", value: "ada@example.com", href: "mailto:ada@example.com" },
      { kind: "phone", value: "+44 20 7946 0958", href: "tel:+442079460958" },
    ]);
  });

  it("leaves out whatever isn't shared", () => {
    expect(profileContactRows({ email: null, phone: "415 555 0134" })).toEqual([
      { kind: "phone", value: "415 555 0134", href: "tel:4155550134" },
    ]);
    expect(profileContactRows({ email: null, phone: null })).toEqual([]);
  });
});

describe("memberBannerUri", () => {
  it("serves stored banners through the member banner asset route", () => {
    expect(memberBannerUri("member-1/profile-banner/abc")).toBe(
      `${API_URL}/asset/member-banner/member-1/profile-banner/abc`,
    );
  });

  it("passes direct image addresses through", () => {
    expect(memberBannerUri("https://cdn.example.com/banner.png")).toBe(
      "https://cdn.example.com/banner.png",
    );
    expect(memberBannerUri("data:image/png;base64,AAAA")).toBe("data:image/png;base64,AAAA");
  });
});
