// @vitest-environment jsdom
import { Either } from "effect";
import { describe, expect, it } from "vitest";
import {
  decodeProvenanceAttrs,
  type ProvenanceAttrs,
  type ProvenanceCallResourceSource,
  provenanceAttrsFromHtml,
  provenanceAttrsToHtml,
  provenanceMark,
  provenanceMarksEquivalence,
} from "#isomorphic/provenance/attrs.ts";

describe("story provenance sources", () => {
  it("decodes the story message kinds with and without a gate", () => {
    const decoded = decodeProvenanceAttrs({
      sources: [
        { kind: "chat_message", ref: "message-1", quote: "ship it", gate: "circle:team1" },
        { kind: "dm_message", ref: "message-2", quote: null, gate: "pair:alice:bob" },
        { kind: "decision", ref: "decision-1", quote: null },
        { kind: "agent_message", ref: "message-3", quote: null, gate: "agentChat:chat1" },
        { kind: "coding_session", ref: "session-1", quote: null, gate: "member:alice" },
      ],
    });

    expect(Either.isRight(decoded)).toBe(true);
  });

  it("decodes a gated resource source and rejects a malformed gate", () => {
    const resource = {
      kind: "resource",
      provider: "web",
      ref: "web:https://example.com",
      label: "Example",
      url: "https://example.com",
      part: { partId: "body", kind: "body", url: null, author: null, bot: false },
      quote: "the excerpt",
      via: { kind: "chat_message", ref: "message-1" },
      gate: "member:alice",
    };

    expect(Either.isRight(decodeProvenanceAttrs({ sources: [resource] }))).toBe(true);
    expect(
      Either.isLeft(decodeProvenanceAttrs({ sources: [{ ...resource, gate: "everyone" }] })),
    ).toBe(true);
    expect(
      Either.isLeft(
        decodeProvenanceAttrs({
          sources: [{ kind: "post", ref: "post-1", quote: null, gate: "pair:bob:alice" }],
        }),
      ),
    ).toBe(true);
  });
});

describe("provenance HTML attributes", () => {
  const spanWithSources = (sources: string | null) => {
    const element = document.createElement("span");

    element.setAttribute("data-provenance", "");
    if (sources !== null) {
      element.setAttribute("data-provenance-sources", sources);
    }

    return element;
  };

  it("round-trips rendered attributes back through parsing", () => {
    const attrs: ProvenanceAttrs = {
      sources: [
        { kind: "post", ref: "post-1", quote: "ship on Friday" },
        { kind: "reply", ref: "reply-9", quote: null },
        { kind: "resolution_note", ref: "decision-1", quote: "wait for the status page" },
      ],
    };
    const rendered = provenanceAttrsToHtml(attrs);
    const parsed = provenanceAttrsFromHtml(spanWithSources(rendered["data-provenance-sources"]));
    const decoded = decodeProvenanceAttrs(parsed);

    expect(Either.isRight(decoded)).toBe(true);
    if (Either.isRight(decoded)) {
      expect(decoded.right).toStrictEqual(attrs);
    }
  });

  it("round-trips a resource source beside message sources", () => {
    const attrs: ProvenanceAttrs = {
      sources: [
        { kind: "reply", ref: "reply-9", quote: "we should wait" },
        {
          kind: "resource",
          provider: "linear",
          ref: "linear:issue:REI-123",
          label: "REI-123 · Retry the sync",
          url: "https://linear.app/example/issue/REI-123",
          part: {
            partId: "comment:c-1",
            kind: "comment",
            url: "https://linear.app/example/issue/REI-123#comment-c-1",
            author: "Dana",
            bot: false,
          },
          quote: "the sync fails on the second page",
          via: { kind: "reply", ref: "reply-9" },
        },
      ],
    };
    const rendered = provenanceAttrsToHtml(attrs);
    const parsed = provenanceAttrsFromHtml(spanWithSources(rendered["data-provenance-sources"]));
    const decoded = decodeProvenanceAttrs(parsed);

    expect(Either.isRight(decoded)).toBe(true);
    if (Either.isRight(decoded)) {
      expect(decoded.right).toStrictEqual(attrs);
    }
  });

  it("rejects a resource source without a quote or with a message-only shape", () => {
    const resource = {
      kind: "resource",
      provider: "github",
      ref: "github:pull_request:acme/app#12",
      label: "acme/app#12",
      url: "https://github.com/acme/app/pull/12",
      part: { partId: "body", kind: "body", url: null, author: null, bot: false },
      via: null,
    };

    expect(Either.isLeft(decodeProvenanceAttrs({ sources: [{ ...resource, quote: null }] }))).toBe(
      true,
    );
    expect(Either.isLeft(decodeProvenanceAttrs({ sources: [{ ...resource, quote: "" }] }))).toBe(
      true,
    );
    expect(
      Either.isLeft(
        decodeProvenanceAttrs({ sources: [{ kind: "resource", ref: "x", quote: "quoted" }] }),
      ),
    ).toBe(true);
  });

  it("round-trips native call snapshots and rejects incomplete transcript metadata", () => {
    const source = {
      kind: "resource",
      provider: "reintersect",
      ref: "reintersect:call:call-1",
      label: "Capacity call",
      url: "https://app.reintersect.com/circles/team/conversation/post-1/call/call-1/summary",
      part: {
        partId: "segment-7",
        kind: "transcript",
        url: "https://app.reintersect.com/circles/team/conversation/post-1/call/call-1/summary?pane=transcript&segment=7&transcriptVersion=2",
        author: "Dana",
        bot: false,
        call: {
          callId: "call-1",
          transcriptVersion: 2,
          segmentId: "segment-7",
          seq: 7,
          participantId: "guest-1",
          speakerKind: "guest",
          startMs: 120_000,
          endMs: 122_000,
        },
      },
      quote: "Batching processed 120 requests each minute.",
      excerpt: "Batching processed 120 requests each minute. We can use that capacity.",
      via: null,
    } satisfies ProvenanceCallResourceSource;
    const attrs = { sources: [source] };
    const rendered = provenanceAttrsToHtml(attrs);
    const parsed = provenanceAttrsFromHtml(spanWithSources(rendered["data-provenance-sources"]));

    expect(Either.getOrThrow(decodeProvenanceAttrs(parsed))).toEqual(attrs);
    expect(
      Either.isLeft(
        decodeProvenanceAttrs({
          sources: [{ ...source, part: { ...source.part, kind: "summary" } }],
        }),
      ),
    ).toBe(true);
    expect(
      Either.isLeft(
        decodeProvenanceAttrs({
          sources: [{ ...source, part: { ...source.part, call: undefined } }],
        }),
      ),
    ).toBe(true);
    expect(
      Either.isLeft(
        decodeProvenanceAttrs({
          sources: [
            {
              ...source,
              part: { ...source.part, call: { ...source.part.call, transcriptVersion: -1 } },
            },
          ],
        }),
      ),
    ).toBe(true);
  });

  it("rejects resource links that are not http or https", () => {
    const resource = {
      kind: "resource",
      provider: "web",
      ref: "web:https://example.com",
      label: "Example",
      url: "https://example.com",
      part: { partId: "body", kind: "body", url: null, author: null, bot: false },
      quote: "quoted",
      via: null,
    };

    expect(Either.isRight(decodeProvenanceAttrs({ sources: [resource] }))).toBe(true);
    expect(
      Either.isLeft(
        decodeProvenanceAttrs({ sources: [{ ...resource, url: "javascript:alert(1)" }] }),
      ),
    ).toBe(true);
    expect(
      Either.isLeft(
        decodeProvenanceAttrs({
          sources: [{ ...resource, part: { ...resource.part, url: "data:text/html,hi" } }],
        }),
      ),
    ).toBe(true);
  });

  it("parses an absent or malformed attribute to a null source list", () => {
    expect(provenanceAttrsFromHtml(spanWithSources(null))).toStrictEqual({ sources: null });
    expect(provenanceAttrsFromHtml(spanWithSources("{not json"))).toStrictEqual({ sources: null });
  });

  it("builds a mark only when citations are present", () => {
    const sources = [{ kind: "post", ref: "post-1", quote: null }] as const;

    expect(provenanceMark([])).toEqual([]);
    expect(provenanceMark(sources)).toEqual([{ type: "provenance", attrs: { sources } }]);
  });
});

describe("provenanceMarksEquivalence", () => {
  it("ignores object key insertion order", () => {
    expect(
      provenanceMarksEquivalence(
        [
          {
            type: "provenance",
            attrs: { sources: [{ kind: "post", ref: "post-1", quote: "Source" }] },
          },
        ],
        [
          {
            attrs: { sources: [{ quote: "Source", ref: "post-1", kind: "post" }] },
            type: "provenance",
          },
        ],
      ),
    ).toBe(true);
  });
});
