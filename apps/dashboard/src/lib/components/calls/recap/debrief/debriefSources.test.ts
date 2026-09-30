import type { DebriefProvenanceInput } from "./types";
import { describe, expect, it, vi } from "vitest";
import { callMoment, DEBRIEF_MEMORIES, debriefMemory } from "./debriefFixtures";
import { debriefSource, formatDebriefDate, isExternalSource } from "./debriefSources";

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

const OBSERVED_AT = Date.UTC(2026, 8, 10, 11, 0);

const INTRO_AT = Date.UTC(2026, 8, 2, 15, 0);

const POST = {
  id: "post-security",
  aiGeneratedTitle: "Security review",
  team: { slug: "vendors" },
};

const provenance = (overrides: Partial<DebriefProvenanceInput>): DebriefProvenanceInput => ({
  observedAt: OBSERVED_AT,
  decisionId: null,
  externalUrl: null,
  callSegmentSeq: null,
  callSegmentStartMs: null,
  ...overrides,
});

describe("debriefSource", () => {
  it("links a call source to the earlier recap at the cited moment, labelled by its date", () => {
    expect(debriefSource(DEBRIEF_MEMORIES.price)).toEqual({
      key: "call:call-northwind-sep2",
      kind: "call",
      label: `From ${formatDebriefDate(INTRO_AT)} · Northwind intro`,
      description: "Call · Northwind intro · 12:34",
      title: "Northwind intro",
      href: "/circles/vendors/conversation/post-northwind/call/call-northwind-sep2/summary?source=citation&segment=14",
    });
  });

  it("names an untitled call after its conversation, dates it by the memory and drops the link without a circle", () => {
    const source = debriefSource(
      debriefMemory({
        id: "untitled",
        provenance: callMoment({
          call: {
            id: "call-untitled",
            postId: "post-untitled",
            title: "  ",
            at: OBSERVED_AT,
            startedAt: null,
            post: { id: "post-untitled", aiGeneratedTitle: "Pricing thread" },
          },
          seq: 3,
          startSeconds: 65,
        }),
      }),
    );

    expect(source.label).toBe(`From ${formatDebriefDate(OBSERVED_AT)} · Pricing thread`);
    expect(source.description).toBe("Call · Pricing thread · 1:05");
    expect(source.href).toBeNull();
  });

  it("links a conversation, a reply and a decision", () => {
    expect(
      debriefSource(debriefMemory({ id: "thread", provenance: provenance({ post: POST }) })),
    ).toEqual({
      key: "post:post-security",
      kind: "conversation",
      label: `From ${formatDebriefDate(OBSERVED_AT)} · Security review`,
      description: "Conversation · Security review",
      title: "Security review",
      href: "/circles/vendors/conversation/post-security",
    });

    const reply = debriefSource(
      debriefMemory({
        id: "reply",
        provenance: provenance({ post: POST, reply: { id: "reply-1", repliesToId: null } }),
      }),
    );

    expect(reply.kind).toBe("conversation");
    expect(reply.href?.startsWith("/circles/vendors/conversation/post-security#")).toBe(true);
    expect(
      debriefSource(
        debriefMemory({
          id: "decided",
          provenance: provenance({ post: POST, decisionId: "decision-1" }),
        }),
      ),
    ).toEqual({
      key: "decision:decision-1",
      kind: "decision",
      label: "Decision · Security review",
      description: "Decision · Security review",
      title: "Security review",
      href: "/circles/vendors/conversation/post-security",
    });
  });

  it("opens a synced connector resource, or the external link by its host", () => {
    const synced = debriefSource(
      debriefMemory({
        id: "linear",
        provenance: provenance({
          connectorResource: {
            title: "ENG-12 SOC 2 follow-up",
            url: "https://linear.app/acme/issue/ENG-12",
            syncedAt: OBSERVED_AT,
          },
        }),
      }),
    );
    const external = debriefSource(
      debriefMemory({
        id: "doc",
        provenance: provenance({ externalUrl: "https://docs.example.com/soc2" }),
      }),
    );

    expect(synced).toMatchObject({ kind: "connector", label: "ENG-12 SOC 2 follow-up" });
    expect(isExternalSource(synced)).toBe(true);
    expect(external).toMatchObject({
      kind: "connector",
      label: "docs.example.com",
      href: "https://docs.example.com/soc2",
    });
  });

  it("falls back to when memory learned it, without a link", () => {
    expect(debriefSource(debriefMemory({ id: "bare" }))).toEqual({
      key: "memory:bare",
      kind: "memory",
      label: `Remembered ${formatDebriefDate(INTRO_AT)}`,
      description: `Remembered ${formatDebriefDate(INTRO_AT)}`,
      title: null,
      href: null,
    });
    expect(
      debriefSource(debriefMemory({ id: "manual", provenance: provenance({}) })),
    ).toMatchObject({
      kind: "memory",
      label: `Remembered ${formatDebriefDate(OBSERVED_AT)}`,
      href: null,
    });
  });
});
