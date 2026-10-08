/// <reference types="jest" />

import { chatArchiveHref } from "./archiveProvider";

describe("chatArchiveHref", () => {
  it("opens each provider's archive route", () => {
    expect(chatArchiveHref({ provider: "slack", slug: "frens" })).toEqual({
      pathname: "/circle/[slug]/slack",
      params: { slug: "frens" },
    });
    expect(chatArchiveHref({ messageId: "sam_1", provider: "discord", slug: "frens" })).toEqual({
      pathname: "/circle/[slug]/discord",
      params: { slug: "frens", message: "sam_1" },
    });
  });
});
