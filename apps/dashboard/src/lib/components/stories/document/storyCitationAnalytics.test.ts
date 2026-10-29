import type {
  ProvenanceCallResourceSource,
  ProvenanceExternalResourceSource,
  ProvenanceSource,
} from "@reintersect/tiptap/isomorphic";
import type { CitationDataAdapter } from "@reintersect/tiptap-svelte/adapters";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { provideStoryCitationAnalytics, storyCitationSourceKinds } from "./storyCitationAnalytics";

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  inherited: undefined as CitationDataAdapter | undefined,
  provided: [] as Array<CitationDataAdapter>,
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));

vi.mock("@reintersect/tiptap-svelte/adapters", () => ({
  useCitationDataAdapter: () => mocks.inherited,
  setCitationDataAdapter: (adapter: CitationDataAdapter) => {
    mocks.provided.push(adapter);
  },
}));

const REPLY: ProvenanceSource = { kind: "reply", ref: "reply-1", quote: null };

const POST: ProvenanceSource = { kind: "post", ref: "post-1", quote: null };

const GITHUB: ProvenanceExternalResourceSource = {
  kind: "resource",
  provider: "github",
  ref: "github-1",
  label: "reintersect#42",
  url: "https://github.com/reintersect/reintersect/pull/42",
  part: { partId: "part-1", kind: "body", url: null, author: null, bot: false },
  quote: "Ship on Friday",
  via: null,
};

const CALL: ProvenanceCallResourceSource = {
  ...GITHUB,
  provider: "reintersect",
  ref: "call-1",
  part: {
    partId: "segment-1",
    kind: "transcript",
    url: null,
    author: null,
    bot: false,
    call: {
      callId: "call-1",
      transcriptVersion: 1,
      segmentId: "segment-1",
      seq: 3,
      participantId: "participant-1",
      speakerKind: "member",
      startMs: 1000,
      endMs: 4000,
    },
  },
};

describe("storyCitationSourceKinds", () => {
  it("names each kind once in the analytics vocabulary", () => {
    expect(storyCitationSourceKinds([REPLY, POST, REPLY])).toEqual(["reply", "conversation"]);
  });

  it("tells call moments apart from outside resources", () => {
    expect(storyCitationSourceKinds([CALL, GITHUB])).toEqual(["call", "resource"]);
  });

  it("names a coding session by its own kind", () => {
    expect(
      storyCitationSourceKinds([{ kind: "coding_session", ref: "session-1", quote: null }]),
    ).toEqual(["codingSession"]);
  });
});

describe("provideStoryCitationAnalytics", () => {
  beforeEach(() => {
    mocks.capture.mockReset();
    mocks.provided.length = 0;
  });

  it("captures one event per opened popover and keeps the inherited hook", () => {
    const inheritedOpen = vi.fn();

    mocks.inherited = { useCitationSource: vi.fn(), onOpen: inheritedOpen };
    provideStoryCitationAnalytics("story-1");
    mocks.provided[0]?.onOpen?.([REPLY, POST]);

    expect(mocks.capture).toHaveBeenCalledTimes(1);
    expect(mocks.capture).toHaveBeenCalledWith("story_citation_opened", {
      story_id: "story-1",
      source_kinds: ["reply", "conversation"],
    });
    expect(inheritedOpen).toHaveBeenCalledWith([REPLY, POST]);
  });

  it("leaves citations alone when no citation data is provided", () => {
    mocks.inherited = undefined;
    provideStoryCitationAnalytics("story-1");

    expect(mocks.provided).toEqual([]);
  });
});
