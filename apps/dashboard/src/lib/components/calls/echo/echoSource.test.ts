import { describe, expect, it, vi } from "vitest";
import { echoSource, quoteSourceLink } from "./echoSource";

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

const APP = "https://app.reintersect.com";
const RECAP = `${APP}/circles/launch/conversation/post-1/call/call-1/summary`;

describe("echoSource", () => {
  it("opens a call echo in the transcript", () => {
    expect(
      echoSource({
        permalink: "/circles/launch/conversation/post-1/call/call-1/summary?segment=14",
      }),
    ).toEqual({ kind: "call", label: "Open in transcript" });
  });

  it("opens a conversation echo in the conversation", () => {
    expect(echoSource({ permalink: "/circles/launch/conversation/post-12" })).toEqual({
      kind: "conversation",
      label: "Open the conversation",
    });
  });
});

describe("quoteSourceLink", () => {
  it("shows a call citation that lands on the recap as a reference", () => {
    expect(quoteSourceLink({ href: RECAP })).toEqual({
      _tag: "reference",
      attrs: { provider: "reintersect", identifier: "call:call-1", url: RECAP, title: null },
    });
  });

  it("shows a conversation citation as a reference", () => {
    const conversation = `${APP}/circles/launch/conversation/post-12`;

    expect(quoteSourceLink({ href: conversation })).toEqual({
      _tag: "reference",
      attrs: {
        provider: "reintersect",
        identifier: "post:post-12",
        url: conversation,
        title: null,
      },
    });
  });

  it("keeps the transcript link for a citation of one turn", () => {
    const href = `${RECAP}?source=citation&segment=14`;

    expect(quoteSourceLink({ href })).toEqual({
      _tag: "source",
      source: { kind: "call", label: "Open in transcript" },
    });
  });

  it("keeps the caller's source for a link the primitive cannot classify", () => {
    const href = `${APP}/circles/launch`;
    const source = { kind: "decision", label: "Open the decision" } as const;

    expect(quoteSourceLink({ href, source })).toEqual({ _tag: "source", source });
  });

  it("names the source from the link when the caller gives none", () => {
    const href = `${APP}/circles/launch/conversation/post-12#reply-reply-3`;

    expect(quoteSourceLink({ href })).toEqual({
      _tag: "source",
      source: { kind: "conversation", label: "Open the conversation" },
    });
  });
});
