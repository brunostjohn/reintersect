import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { PublicLinkKindSchema } from "#types/publicLink";
import {
  getPublicLinkEmbedUrl,
  kindOfSegment,
  PUBLIC_LINK_SEGMENTS,
  publicLinkEmbedPath,
  publicLinkPath,
} from "./publicLinkUrls";

const TOKEN = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLM-_01";

describe("public link segments", () => {
  it("reads every kind back from its share app segment", () => {
    expect(
      PublicLinkKindSchema.literals.map((kind) => kindOfSegment(PUBLIC_LINK_SEGMENTS[kind])),
    ).toEqual([
      Option.some("post"),
      Option.some("decision"),
      Option.some("agentChat"),
      Option.some("passport"),
      Option.some("chatMessage"),
      Option.some("chatConversation"),
      Option.some("story"),
    ]);
  });

  it.each(["agentChat", "chatMessage", "Post", "call", "embed", ""])(
    "knows no kind for %j",
    (segment) => {
      expect(kindOfSegment(segment)).toEqual(Option.none());
    },
  );
});

describe("public link paths", () => {
  it.each([
    ["post", `/post/${TOKEN}`],
    ["decision", `/decision/${TOKEN}`],
    ["agentChat", `/chat/${TOKEN}`],
    ["passport", `/passport/${TOKEN}`],
    ["chatMessage", `/message/${TOKEN}`],
    ["chatConversation", `/conversation/${TOKEN}`],
    ["story", `/story/${TOKEN}`],
  ] as const)("puts the %s page and its embed under the kind's segment", (kind, page) => {
    expect(publicLinkPath({ kind, token: TOKEN })).toBe(page);
    expect(publicLinkEmbedPath({ kind, token: TOKEN })).toBe(`/embed${page}`);
  });

  it("builds the embed URL from the embed path", () => {
    const origin = "https://shared.reintersect.com";

    expect(getPublicLinkEmbedUrl({ origin, kind: "decision", token: TOKEN })).toBe(
      new URL(publicLinkEmbedPath({ kind: "decision", token: TOKEN }), origin).toString(),
    );
  });

  it("keeps a token with reserved characters inside its segment", () => {
    expect(publicLinkEmbedPath({ kind: "post", token: "a/b?c" })).toBe("/embed/post/a%2Fb%3Fc");
  });
});
