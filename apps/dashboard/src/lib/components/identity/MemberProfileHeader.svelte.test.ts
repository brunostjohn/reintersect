import type { MemberCardPerson, MemberProfileView } from "./types";
import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { getRedirectUrl } from "$lib/utils";
import MemberProfileHeader from "./MemberProfileHeader.svelte";

vi.mock("$lib/components/ui/RowAvatar.svelte", () => ({ default: vi.fn() }));

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const PERSON: MemberCardPerson = {
  subtitle: null,
  timeZone: null,
  inCallSince: null,
  customStatusEmoji: null,
  customStatusText: null,
  customStatusUntil: null,
  user: null,
};

const PROFILE: MemberProfileView = {
  bannerImage: "member-1/profile-banner/image",
  bannerAccent: null,
  bio: null,
  links: [],
  phone: null,
  email: null,
  shareEmail: false,
};

test("renders authenticated responsive member banners at the supplied slot size", () => {
  const { container } = render(MemberProfileHeader, {
    memberId: "member-1",
    person: PERSON,
    profile: PROFILE,
    bannerSizes: "448px",
  });

  for (const source of container.querySelectorAll(
    "[data-member-banner] source, [data-member-banner] img",
  )) {
    expect(source.getAttribute("sizes")).toBe("448px");
    expect(source.getAttribute("srcset")).toContain("/asset/member-banner/");
    expect(source.getAttribute("srcset")).toContain("2048w");
  }
  expect(container.querySelectorAll("[data-member-banner] source")).toHaveLength(2);
});

test("uses the measured banner width when the profile card slot differs", () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(512);
  const { container } = render(MemberProfileHeader, {
    memberId: "member-1",
    person: PERSON,
    profile: PROFILE,
  });

  expect(container.querySelector("[data-member-banner] img")?.getAttribute("sizes")).toBe("512px");
});

test("falls back from variants to the secure original, then to the compact header", async () => {
  const { container } = render(MemberProfileHeader, {
    memberId: "member-1",
    person: PERSON,
    profile: PROFILE,
  });
  const variant = container.querySelector("[data-member-banner] img");

  expect(variant).not.toBeNull();
  if (!variant) return;

  await fireEvent.error(variant);
  const original = container.querySelector("[data-member-banner] img");

  expect(original?.getAttribute("src")).toBe(
    getRedirectUrl("member-banner", PROFILE.bannerImage ?? ""),
  );
  expect(original?.hasAttribute("srcset")).toBe(false);
  expect(container.querySelector("[data-member-banner] source")).toBeNull();
  if (!original) return;

  await fireEvent.error(original);

  expect(container.querySelector('[data-member-profile="compact"]')).not.toBeNull();
});

test.each([
  "blob:https://app.example.com/preview",
  "data:image/png;base64,AAAA",
  "https://images.example.com/banner.png?signature=unchanged",
])("preserves a direct member banner without transformed sources: %s", (image) => {
  const { container } = render(MemberProfileHeader, {
    memberId: "member-1",
    person: PERSON,
    profile: { ...PROFILE, bannerImage: image },
  });

  expect(container.querySelector("[data-member-banner] img")?.getAttribute("src")).toBe(image);
  expect(container.querySelector("[data-member-banner] source")).toBeNull();
});
