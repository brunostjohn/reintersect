import type { RecapClipCall } from "@reintersect/recap-svelte/clipboard";
import type { CallClip } from "@reintersect/tiptap/isomorphic";
import { callClipHref } from "@reintersect/tiptap/isomorphic";
import { describe, expect, it } from "vitest";
import { isTranscriptClip, recapClipsClipboardPayload } from "./recapClipboard";

const summaryClip: CallClip = {
  source: {
    _tag: "app",
    url: "https://app.reintersect.com/circles/eng/conversation/post_1/call/call_1/summary?item=item%3A1.2&pane=transcript&transcriptVersion=2",
  },
  title: "Pricing with Northwind",
  body: {
    _tag: "summary",
    target: { _tag: "item", topic: 1, item: 2 },
    lines: ["Northwind quoted $18 per seat."],
  },
  text: "Northwind quoted $18 per seat.",
};

const transcriptClip: CallClip = {
  ...summaryClip,
  body: {
    _tag: "transcript",
    fromSeq: 4,
    toSeq: 4,
    startMs: 872_000,
    spokenAt: null,
    turns: [{ name: "Fabia", text: "We should add telemetry." }],
  },
  text: "Fabia: We should add telemetry.",
};

const call: RecapClipCall = {
  source: { _tag: "app", url: summaryClip.source.url },
  title: summaryClip.title,
  timelineOriginMs: null,
};

describe("recapClipsClipboardPayload", () => {
  it.each([
    { state: "current", historicalTranscript: false },
    { state: "historical", historicalTranscript: true },
  ])(
    "keeps summary-only copying identity-aware and clears a $state transcript pin",
    ({ historicalTranscript }) => {
      const payload = recapClipsClipboardPayload({
        clips: [summaryClip],
        call,
        text: summaryClip.text,
        historicalTranscript,
      });

      expect(payload.html).toContain("data-quote-source");
      expect(payload.html).toContain("callSummary");
      expect(payload.html).toContain("data-rei-call-clip");
      expect(payload.html).toContain("item%3A1.2");
      expect(payload.html).not.toContain("transcriptVersion");
      expect(payload.text).toBe(summaryClip.text);
    },
  );

  it("makes a mixed historical selection plain so clip paste handlers keep all selected text", () => {
    expect(isTranscriptClip(transcriptClip)).toBe(true);

    const payload = recapClipsClipboardPayload({
      clips: [transcriptClip, summaryClip],
      call,
      text: `${transcriptClip.text}\n${summaryClip.text}`,
      historicalTranscript: true,
    });

    expect(payload.html).not.toContain("data-rei-call-clip");
    expect(payload.html).toContain("We should add telemetry");
    expect(payload.html).toContain("Northwind quoted $18 per seat");
    expect(payload.html).toContain("transcriptVersion=2");
    const transcriptHref = callClipHref(transcriptClip).replaceAll("&", "&amp;");
    const summaryHref = callClipHref({
      ...summaryClip,
      source: {
        _tag: "app",
        url: "https://app.reintersect.com/circles/eng/conversation/post_1/call/call_1/summary?item=item%3A1.2",
      },
    }).replaceAll("&", "&amp;");
    expect(payload.html).toContain(`<a href="${transcriptHref}">${transcriptHref}</a>`);
    expect(payload.html).toContain(`<a href="${summaryHref}">${summaryHref}</a>`);
    expect(payload.text).toContain("We should add telemetry");
    expect(payload.text).toContain("Northwind quoted $18 per seat");
    expect(payload.text).toContain("transcriptVersion=2");
  });
});
