import { expect, test } from "vitest";
import { getRedirectUrl } from "$lib/utils";
import { memberBannerUrl } from "./memberProfile";

test("keeps stored member banners on their organization-authorized endpoint", () => {
  const key = "member-1/profile-banner/image";

  expect(memberBannerUrl(key)).toBe(getRedirectUrl("member-banner", key));
});

test.each([
  "blob:https://app.example.com/preview",
  "data:image/png;base64,AAAA",
  "https://images.example.com/banner.png?signature=unchanged",
])("preserves direct member banner sources: %s", (image) => {
  expect(memberBannerUrl(image)).toBe(image);
});
