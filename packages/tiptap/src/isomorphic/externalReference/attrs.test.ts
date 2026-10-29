import { normalizeLinkUrl } from "@reintersect/effect/links";
import { Option, Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  ExternalReferenceAttrsSchema,
  externalReferenceAnchorText,
  externalReferenceLabel,
  externalReferenceText,
  makeExternalReferenceNode,
  parseReferenceUrl,
  storyReferenceTitle,
  webReferenceDisplayUrl,
} from "./attrs.ts";

const appOrigins = ["https://preview.reintersect.dev"];

const isAttrs = Schema.is(ExternalReferenceAttrsSchema);

const webUrl = "https://www.example.com/blog/posts/2026/why-references-matter?utm_source=x&page=2";

describe("web references", () => {
  it("round-trips a pasted page through the node attrs", () => {
    const attrs = parseReferenceUrl(webUrl, { appOrigins });

    expect(attrs).toEqual({
      provider: "web",
      identifier: "https://www.example.com/blog/posts/2026/why-references-matter?page=2",
      url: webUrl,
      title: null,
    });
    expect(attrs && isAttrs(attrs)).toBe(true);
    expect(attrs && makeExternalReferenceNode(attrs)).toEqual({ type: "externalReference", attrs });
  });

  it("rejects a mismatched identifier and unsafe protocols", () => {
    expect(
      isAttrs({ provider: "web", identifier: "https://example.com/", url: webUrl, title: null }),
    ).toBe(false);
    expect(
      isAttrs({
        provider: "web",
        identifier: "javascript:alert(1)",
        url: "javascript:alert(1)",
        title: null,
      }),
    ).toBe(false);
    expect(parseReferenceUrl("javascript:alert(1)", { appOrigins })).toBeUndefined();
  });

  it("skips media and asset host addresses", () => {
    expect(parseReferenceUrl("https://example.com/photos/cat.PNG", { appOrigins })).toBeUndefined();
    expect(
      parseReferenceUrl("https://apollo.cdn.reintersect.com/files/report", { appOrigins }),
    ).toBeUndefined();
  });

  it("labels a page by its title or its trimmed address", () => {
    const url = "https://www.example.com/blog/posts/2026/why-references-matter-for-teams?page=2";
    const attrs = { provider: "web" as const, identifier: normalizeLinkUrl(url), url };
    const label = "example.com/blog/posts/2026/why-references-matter-…";

    expect(webReferenceDisplayUrl(attrs.identifier)).toBe(label);
    expect(webReferenceDisplayUrl(webUrl)).toBe(
      "example.com/blog/posts/2026/why-references-matter",
    );
    expect(webReferenceDisplayUrl("https://example.com/")).toBe("example.com");
    expect(webReferenceDisplayUrl("https://example.com/docs/")).toBe("example.com/docs");
    expect(externalReferenceLabel({ ...attrs, title: "Why references matter" })).toBe(
      "Why references matter",
    );
    expect(externalReferenceText({ ...attrs, title: null })).toBe(`${label} (${url})`);
  });
});

describe("Reintersect references", () => {
  const conversationUrl = "https://app.reintersect.com/circles/acme/conversation/post_1";
  const devDecisionUrl = "http://localhost:5173/circles/acme/conversation/post_1#decision-dec_1";

  it("preserves native chat message identity and hash through reference attributes", () => {
    const url = "https://app.reintersect.com/circles/acme#chat-message_1";
    const attrs = parseReferenceUrl(url, { appOrigins });

    expect(attrs).toEqual({
      provider: "reintersect",
      identifier: "message:message_1",
      url,
      title: null,
    });
    expect(isAttrs(attrs)).toBe(true);
    expect(isAttrs({ ...attrs, identifier: "post:message_1" })).toBe(false);
    expect(attrs && makeExternalReferenceNode(attrs)).toEqual({ type: "externalReference", attrs });
    expect(attrs && externalReferenceText(attrs)).toBe(`Message (${url})`);
  });

  it("keeps only native message anchors neutral without changing plaintext URLs", () => {
    const url = "https://app.reintersect.com/circles/acme#chat-message_1";
    const attrs = {
      provider: "reintersect",
      identifier: "message:message_1",
      url,
      title: "Cached private message prose",
    };

    expect(externalReferenceAnchorText(attrs)).toBe("Message");
    expect(externalReferenceAnchorText(attrs, { block: true })).toBe("Message\n");
    expect(externalReferenceText(attrs)).toBe(`Cached private message prose (${url})`);
    expect(externalReferenceAnchorText({ ...attrs, url: "#chat-message_1" })).toBe("");
    expect(externalReferenceAnchorText({ ...attrs, identifier: "post:message_1" })).toBe("");

    const post = parseReferenceUrl(conversationUrl, { appOrigins });

    expect(externalReferenceAnchorText(post)).toBe(externalReferenceText(post));
    expect(externalReferenceAnchorText(post, { block: true })).toBe("");
  });

  it("round-trips conversations, decisions and agent chats", () => {
    expect(parseReferenceUrl(conversationUrl, { appOrigins })).toEqual({
      provider: "reintersect",
      identifier: "post:post_1",
      url: conversationUrl,
      title: null,
    });

    const decision = parseReferenceUrl(devDecisionUrl, { appOrigins });

    expect(decision?.identifier).toBe("decision:dec_1");
    expect(decision && isAttrs(decision)).toBe(true);
    expect(
      parseReferenceUrl("https://preview.reintersect.dev/agents/conv_1", { appOrigins }),
    ).toMatchObject({ provider: "reintersect", identifier: "agent:conv_1" });
  });

  it("reads a call and its recap as one call, keeping the recap's anchor", () => {
    const callUrl = `${conversationUrl}/call/call_1`;
    const recapUrl = `${callUrl}/summary`;
    const call = parseReferenceUrl(`${callUrl}?from=echo`, { appOrigins });
    const recap = parseReferenceUrl(`${recapUrl}?source=citation&segment=4`, { appOrigins });

    expect(call).toEqual({
      provider: "reintersect",
      identifier: "call:call_1",
      url: callUrl,
      title: null,
    });
    expect(recap).toEqual({
      provider: "reintersect",
      identifier: "call:call_1",
      url: `${recapUrl}?segment=4`,
      title: null,
    });
    expect(call && isAttrs(call)).toBe(true);
    expect(recap && isAttrs(recap)).toBe(true);
    expect(
      isAttrs({
        provider: "reintersect",
        identifier: "call:call_1",
        url: `${recapUrl}?source=citation&segment=4`,
        title: null,
      }),
    ).toBe(false);
    expect(
      isAttrs({ provider: "reintersect", identifier: "call:call_2", url: recapUrl, title: null }),
    ).toBe(false);
    expect(
      isAttrs({ provider: "reintersect", identifier: "post:post_1", url: callUrl, title: null }),
    ).toBe(false);
  });

  it("never reads a share app link as a web page", () => {
    const token = "N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";

    expect(parseReferenceUrl(`https://shared.reintersect.com/call/${token}`, { appOrigins })).toBe(
      undefined,
    );
    expect(
      parseReferenceUrl(`https://share.preview.example/call/${token}`, {
        appOrigins,
        shareOrigins: ["https://share.preview.example"],
      }),
    ).toBeUndefined();
  });

  it("decodes stored attrs whose origin is not a known app origin", () => {
    const url = "https://stack-7.example.dev/circles/acme/conversation/post_1";
    const attrs = { provider: "reintersect" as const, identifier: "post:post_1", url, title: null };

    expect(isAttrs(attrs)).toBe(true);
    expect(parseReferenceUrl(url, { appOrigins })?.provider).not.toBe("reintersect");
    expect(parseReferenceUrl(url, { appOrigins: ["https://stack-7.example.dev"] })).toEqual(attrs);
  });

  it("rejects a mismatched identifier", () => {
    expect(
      isAttrs({
        provider: "reintersect",
        identifier: "agent:post_1",
        url: conversationUrl,
        title: null,
      }),
    ).toBe(false);
    expect(
      isAttrs({
        provider: "reintersect",
        identifier: "post:post_2",
        url: conversationUrl,
        title: null,
      }),
    ).toBe(false);
  });

  it("skips other app pages", () => {
    expect(
      parseReferenceUrl("https://app.reintersect.com/circles/acme", { appOrigins }),
    ).toBeUndefined();
    expect(
      parseReferenceUrl("https://preview.reintersect.dev/people/member_1", { appOrigins }),
    ).toBeUndefined();
  });

  it("labels each kind by its title or its kind", () => {
    const base = { provider: "reintersect" as const, url: conversationUrl };

    expect(externalReferenceLabel({ ...base, identifier: "post:post_1", title: null })).toBe(
      "Conversation",
    );
    expect(externalReferenceLabel({ ...base, identifier: "decision:dec_1", title: null })).toBe(
      "Decision",
    );
    expect(externalReferenceLabel({ ...base, identifier: "agent:conv_1", title: null })).toBe(
      "Agent chat",
    );
    expect(externalReferenceLabel({ ...base, identifier: "call:call_1", title: null })).toBe(
      "Call",
    );
    expect(externalReferenceLabel({ ...base, identifier: "message:message_1", title: null })).toBe(
      "Message",
    );
    expect(
      externalReferenceLabel({ ...base, identifier: "post:post_1", title: "Launch plan" }),
    ).toBe("Launch plan");
    expect(externalReferenceText({ ...base, identifier: "post:post_1", title: null })).toBe(
      `Conversation (${conversationUrl})`,
    );
    expect(externalReferenceLabel({ ...base, identifier: "story:story_1", title: null })).toBe(
      "Story",
    );
    expect(externalReferenceLabel({ ...base, identifier: "person:member_1", title: null })).toBe(
      "Person",
    );
    expect(externalReferenceLabel({ ...base, identifier: "circle:eng", title: null })).toBe(
      "Circle",
    );
    expect(externalReferenceLabel({ ...base, identifier: "widget:w_1", title: null })).toBe(
      "Conversation",
    );
  });
});

describe("story, person and circle references", () => {
  const storyUrl = "https://app.reintersect.com/stories/story_1";
  const personUrl = "https://app.reintersect.com/people/member_1";
  const circleUrl = "https://app.reintersect.com/circles/eng";

  it("turns a pasted story link into a story reference", () => {
    const attrs = parseReferenceUrl(`${storyUrl}?from=inbox`, { appOrigins });

    expect(attrs).toEqual({
      provider: "reintersect",
      identifier: "story:story_1",
      url: storyUrl,
      title: null,
    });
    expect(attrs && isAttrs(attrs)).toBe(true);
  });

  it("accepts person and circle references built from their pages", () => {
    expect(
      isAttrs({
        provider: "reintersect",
        identifier: "person:member_1",
        url: personUrl,
        title: null,
      }),
    ).toBe(true);
    expect(
      isAttrs({ provider: "reintersect", identifier: "circle:eng", url: circleUrl, title: null }),
    ).toBe(true);
    expect(
      isAttrs({ provider: "reintersect", identifier: "story:story_1", url: storyUrl, title: null }),
    ).toBe(true);
  });

  it("rejects a reference whose identifier disagrees with its page", () => {
    expect(
      isAttrs({
        provider: "reintersect",
        identifier: "person:member_2",
        url: personUrl,
        title: null,
      }),
    ).toBe(false);
    expect(
      isAttrs({ provider: "reintersect", identifier: "circle:eng", url: personUrl, title: null }),
    ).toBe(false);
    expect(
      isAttrs({
        provider: "reintersect",
        identifier: "person:all",
        url: "https://app.reintersect.com/people/all",
        title: null,
      }),
    ).toBe(false);
  });

  it("titles a story by its emoji and title", () => {
    expect(storyReferenceTitle({ emoji: "🚀", title: " Pricing launch " })).toStrictEqual(
      Option.some("🚀 Pricing launch"),
    );
    expect(storyReferenceTitle({ emoji: null, title: "Pricing launch" })).toStrictEqual(
      Option.some("Pricing launch"),
    );
    expect(storyReferenceTitle({ emoji: " ", title: "Pricing launch" })).toStrictEqual(
      Option.some("Pricing launch"),
    );
    expect(storyReferenceTitle({ emoji: "🚀", title: "  " })).toStrictEqual(Option.none());
  });
});

describe("connector references", () => {
  it("still resolves provider urls first", () => {
    expect(
      parseReferenceUrl("https://linear.app/acme/issue/REI-123/fix", { appOrigins }),
    ).toMatchObject({ provider: "linear", identifier: "REI-123" });
    expect(
      parseReferenceUrl("https://notes.granola.ai/t/7c874ba8-daeb-4dd2-b395-5ee2d4c55118", {
        appOrigins,
      }),
    ).toBeUndefined();
  });
});

describe("integration references", () => {
  const url = "https://vercel.com/acme/web/dpl_9fJ2kQ?tab=logs";
  const attrs = {
    provider: "integration" as const,
    identifier: "cm8x2k1v40000abcd1234efgh:deployment:dpl_9fJ2kQ",
    url,
    title: "Production deploy",
  };

  it("accepts an app id, a kind and an external id over https", () => {
    expect(isAttrs(attrs)).toBe(true);
    expect(isAttrs({ ...attrs, identifier: "app_1:deployment:org/repo:42" })).toBe(true);
    expect(makeExternalReferenceNode(attrs)).toEqual({ type: "externalReference", attrs });
  });

  it.each([
    ["a missing kind", "cm8x2k1v40000abcd1234efgh:dpl_9fJ2kQ"],
    ["an empty external id", "cm8x2k1v40000abcd1234efgh:deployment:"],
    ["an uppercase kind", "cm8x2k1v40000abcd1234efgh:Deployment:dpl_9fJ2kQ"],
    ["a kind past 48 characters", `app_1:${"k".repeat(49)}:dpl_9fJ2kQ`],
    ["an app id past 128 characters", `${"a".repeat(129)}:deployment:dpl_9fJ2kQ`],
    ["an external id past 200 characters", `app_1:deployment:${"x".repeat(201)}`],
  ])("rejects %s", (_, identifier) => {
    expect(isAttrs({ ...attrs, identifier })).toBe(false);
  });

  it("rejects addresses that are not https", () => {
    expect(isAttrs({ ...attrs, url: "http://vercel.com/acme/web/dpl_9fJ2kQ" })).toBe(false);
    expect(isAttrs({ ...attrs, url: "javascript:alert(1)" })).toBe(false);
    expect(isAttrs({ ...attrs, url: "https://user:secret@vercel.com/acme" })).toBe(false);
  });

  it("is never read from a pasted address", () => {
    expect(parseReferenceUrl(url, { appOrigins })).toMatchObject({ provider: "web" });
  });

  it("labels a reference by its title or its trimmed address", () => {
    expect(externalReferenceLabel(attrs)).toBe("Production deploy");
    expect(externalReferenceLabel({ ...attrs, title: null })).toBe(
      "vercel.com/acme/web/dpl_9fJ2kQ",
    );
    expect(externalReferenceText({ ...attrs, title: null })).toBe(
      `vercel.com/acme/web/dpl_9fJ2kQ (${url})`,
    );
  });
});
