import { describe, expect, it } from "vitest";
import { classifyReferenceUrl } from "./referenceUrls";

describe("classifyReferenceUrl", () => {
  it("reads a provider link first", () => {
    expect(classifyReferenceUrl("https://github.com/acme/widgets/pull/12")).toStrictEqual({
      _tag: "provider",
      link: {
        provider: "Github",
        externalRef: "github:pr:acme/widgets#12",
        url: "https://github.com/acme/widgets/pull/12",
      },
    });
  });

  it("reads a Reintersect conversation, decision and agent chat", () => {
    const conversation = "https://app.reintersect.com/circles/eng/conversation/post_1";

    expect(classifyReferenceUrl(conversation)).toStrictEqual({
      _tag: "reintersect",
      link: { provider: "Reintersect", externalRef: "reintersect:post:post_1", url: conversation },
    });
    expect(classifyReferenceUrl(`${conversation}#decision-dec_1`)).toStrictEqual({
      _tag: "reintersect",
      link: {
        provider: "Reintersect",
        externalRef: "reintersect:decision:dec_1",
        url: `${conversation}#decision-dec_1`,
      },
    });
    expect(classifyReferenceUrl("http://localhost:5173/agents/conv_1")).toStrictEqual({
      _tag: "reintersect",
      link: {
        provider: "Reintersect",
        externalRef: "reintersect:agent:conv_1",
        url: "http://localhost:5173/agents/conv_1",
      },
    });
  });

  it("reads a story link as a Reintersect reference", () => {
    expect(
      classifyReferenceUrl("https://app.reintersect.com/stories/story_1?from=inbox"),
    ).toStrictEqual({
      _tag: "reintersect",
      link: {
        provider: "Reintersect",
        externalRef: "reintersect:story:story_1",
        url: "https://app.reintersect.com/stories/story_1",
      },
    });
  });

  it("reads any other page as a web link keyed by its normalized url", () => {
    expect(classifyReferenceUrl("https://Example.com/a?utm_source=x&b=1#top")).toStrictEqual({
      _tag: "web",
      link: {
        provider: "Web",
        externalRef: "web:https://example.com/a?b=1",
        url: "https://Example.com/a?utm_source=x&b=1#top",
      },
    });
  });

  it.each([
    ["mailto:someone@example.com", "protocol"],
    ["ftp://example.com/a", "protocol"],
    ["not a url", "protocol"],
    ["https://example.com/a b", "protocol"],
    ["https://app.reintersect.com/settings", "app_other"],
    ["https://app.reintersect.com/circles/eng", "app_other"],
    ["https://dev.dashboard-internal.corp.reintersect.com/people/p1", "app_other"],
    ["http://localhost:5173/", "app_other"],
    ["https://api.reintersect.com/files/abc", "asset_host"],
    ["https://dev.api-internal.corp.reintersect.com/files/abc", "asset_host"],
    ["https://apollo.cdn.reintersect.com/org/avatar.png", "asset_host"],
    ["https://aphrodite.cdn.reintersect.com/org/file.pdf", "asset_host"],
    ["https://dev.apollo.cdn-internal.corp.reintersect.com/org/a", "asset_host"],
    ["https://staging.aphrodite.cdn-internal.corp.reintersect.com/org/a", "asset_host"],
    ["https://example.com/photo.JPG", "media"],
    ["https://example.com/clip.mp4?t=3", "media"],
    ["https://example.com/logo.svg", "media"],
    ["https://example.com/voice.m4a", "media"],
  ])("skips %s as %s", (url, reason) => {
    expect(classifyReferenceUrl(url)).toStrictEqual({ _tag: "skip", reason });
  });

  it.each([
    "https://example.com/report.pdf",
    "https://example.com/.png",
    "https://example.com/png",
  ])("keeps %s as a web link", (url) => {
    expect(classifyReferenceUrl(url)._tag).toBe("web");
  });
});

describe("classifyReferenceUrl with extra origins", () => {
  it("classifies a conversation link on an extra origin as reintersect", () => {
    const result = classifyReferenceUrl(
      "http://dashboard.rei-local.reintersect.local/circles/general/conversation/abc123",
      { extraOrigins: ["http://dashboard.rei-local.reintersect.local"] },
    );

    expect(result._tag).toBe("reintersect");
  });

  it("treats an unknown path on an extra origin as app_other", () => {
    const result = classifyReferenceUrl("http://dashboard.rei-local.reintersect.local/settings", {
      extraOrigins: ["http://dashboard.rei-local.reintersect.local"],
    });

    expect(result).toEqual({ _tag: "skip", reason: "app_other" });
  });
});

describe("classifyReferenceUrl on the share app", () => {
  const token = "N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";

  it.each([
    `https://shared.reintersect.com/call/${token}`,
    `https://shared.reintersect.com/call/${token}?segment=12`,
    `https://shared.reintersect.com/rsvp/${token}`,
    `https://dev.shared-internal.corp.reintersect.com/call/${token}`,
    "https://staging.shared-internal.corp.reintersect.com/",
  ])("never reads %s as a web page to crawl", (url) => {
    expect(classifyReferenceUrl(url)).toStrictEqual({ _tag: "skip", reason: "share_host" });
  });

  it("skips the configured share origin only when it is named", () => {
    const url = `https://share.preview.example/call/${token}`;

    expect(classifyReferenceUrl(url)._tag).toBe("web");
    expect(
      classifyReferenceUrl(url, { shareOrigins: ["https://share.preview.example"] }),
    ).toStrictEqual({ _tag: "skip", reason: "share_host" });
  });

  it("keeps a look-alike host as a web page", () => {
    expect(classifyReferenceUrl(`https://shared.reintersect.com.example/call/${token}`)._tag).toBe(
      "web",
    );
  });
});
