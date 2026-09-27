import { describe, expect, it } from "@effect/vitest";
import {
  SYSTEM_METADATA_SENTINEL,
  SYSTEM_METADATA_SENTINEL_REPLACEMENT,
} from "@reintersect/effect/utils";
import { Option } from "effect";
import {
  groupCues,
  renderTranscriptLines,
  TRANSCRIPT_GROUP_SPAN_MS,
  transcriptTruncationFooter,
  videoViewHeader,
} from "#assets/videoTranscript";

const cue = (startMs: number, endMs: number, text: string) => ({ startMs, endMs, text });

const HEADER_BASE = {
  fileName: "Launch demo.mp4",
  assetId: "asset-1",
  durationMs: Option.some(83_000),
  range: Option.none(),
};

const NOT_THE_VIDEO =
  "This is not the video itself. It is a machine transcript of the video's audio with [m:ss] timestamps";
const CANNOT_SEE =
  "You cannot see anything between frames or hear anything that is not transcribed.";
const CANNOT_SEE_VIDEO = "You cannot see the video or hear anything that is not transcribed.";
const DOWNLOAD =
  " DownloadAsset copies the real video file into the sandbox if you need to inspect it, for example with ffmpeg.";
const CITE =
  'Cite a moment as <AssetRef assetId="asset-1" time="83" /> (whole seconds from the start, so 1:23 is 83) and embed the video as <Video assetId="asset-1" />.';

describe("groupCues", () => {
  it("merges consecutive cues while the span stays within the limit", () => {
    const groups = groupCues(
      [
        cue(0, 4000, "a"),
        cue(4000, 15_000, "b"),
        cue(15_000, 15_001, "c"),
        cue(16_000, 20_000, "d"),
      ],
      { maxSpanMs: TRANSCRIPT_GROUP_SPAN_MS },
    );

    expect(groups).toEqual([cue(0, 15_000, "a b"), cue(15_000, 20_000, "c d")]);
  });

  it("starts a new group when a single cue exceeds the span", () => {
    expect(
      groupCues([cue(0, 20_000, "long"), cue(20_000, 21_000, "next")], { maxSpanMs: 15_000 }),
    ).toEqual([cue(0, 20_000, "long"), cue(20_000, 21_000, "next")]);
  });

  it("collapses whitespace inside cue text", () => {
    expect(groupCues([cue(0, 1000, " hello\n  world ")], { maxSpanMs: 15_000 })).toEqual([
      cue(0, 1000, "hello world"),
    ]);
  });

  it("returns nothing for no cues", () => {
    expect(groupCues([], { maxSpanMs: 15_000 })).toEqual([]);
  });
});

describe("renderTranscriptLines", () => {
  it("renders timestamped lines for the cues overlapping the range", () => {
    const rendered = renderTranscriptLines({
      cues: [cue(0, 5000, "before"), cue(60_000, 64_000, "one"), cue(83_000, 90_000, "two")],
      fromMs: 60_000,
      toMs: 120_000,
      maxBytes: 1024,
    });

    expect(rendered.text).toBe("[1:00] one\n[1:23] two");
    expect(rendered.truncatedAtMs).toEqual(Option.none());
  });

  it("neutralizes the system metadata sentinel in cue text", () => {
    const rendered = renderTranscriptLines({
      cues: [cue(0, 1000, `a${SYSTEM_METADATA_SENTINEL}b`)],
      fromMs: 0,
      toMs: 1000,
      maxBytes: 1024,
    });

    expect(rendered.text).toBe(`[0:00] a${SYSTEM_METADATA_SENTINEL_REPLACEMENT}b`);
  });

  it("truncates at a line boundary and records the first dropped line", () => {
    const rendered = renderTranscriptLines({
      cues: [
        cue(0, 5000, "abcdefghij"),
        cue(20_000, 25_000, "klmnopqrst"),
        cue(40_000, 45_000, "uvwxyz0123"),
      ],
      fromMs: 0,
      toMs: 60_000,
      maxBytes: 40,
    });

    expect(rendered.text).toBe("[0:00] abcdefghij\n[0:20] klmnopqrst");
    expect(rendered.truncatedAtMs).toEqual(Option.some(40_000));
  });

  it("keeps a whole-character prefix when the first line alone is too long", () => {
    const rendered = renderTranscriptLines({
      cues: [cue(0, 5000, "ééééé"), cue(20_000, 25_000, "next")],
      fromMs: 0,
      toMs: 60_000,
      maxBytes: 10,
    });

    expect(rendered.text).toBe("[0:00] é");
    expect(rendered.truncatedAtMs).toEqual(Option.some(20_000));
  });

  it("renders nothing when no cue overlaps the range", () => {
    expect(
      renderTranscriptLines({
        cues: [cue(0, 1000, "a")],
        fromMs: 1000,
        toMs: 2000,
        maxBytes: 1024,
      }),
    ).toEqual({ text: "", truncatedAtMs: Option.none() });
  });
});

describe("videoViewHeader", () => {
  const details = (label: string) =>
    ['Video: "Launch demo.mp4" asset:asset-1', "Duration: 1:23", `Transcript: ${label}`, CITE].join(
      "\n",
    );

  it.each([
    {
      transcript: "processing",
      label: "still processing, call ViewAsset again in a minute",
    },
    { transcript: "unavailable", label: "not available for this video" },
  ] as const)("does not claim a transcript when it is $transcript", ({ transcript, label }) => {
    expect(
      videoViewHeader({
        ...HEADER_BASE,
        transcript,
        framesFollow: false,
        downloadAvailable: false,
      }),
    ).toBe(
      [
        "This is not the video itself. No transcript or frames are included, only the details below.",
        details(label),
      ].join("\n"),
    );
  });

  it("describes frames without a transcript", () => {
    expect(
      videoViewHeader({
        ...HEADER_BASE,
        transcript: "unavailable",
        framesFollow: true,
        downloadAvailable: true,
      }),
    ).toBe(
      [
        `This is not the video itself. No transcript is included; still frames sampled from the video follow this result. You cannot see anything between frames or hear the audio.${DOWNLOAD}`,
        details("not available for this video"),
      ].join("\n"),
    );
  });

  it.each([
    {
      framesFollow: false,
      downloadAvailable: false,
      intro: `${NOT_THE_VIDEO}. ${CANNOT_SEE_VIDEO}`,
    },
    {
      framesFollow: true,
      downloadAvailable: false,
      intro: `${NOT_THE_VIDEO}, and still frames sampled from the video follow this result. ${CANNOT_SEE}`,
    },
    {
      framesFollow: false,
      downloadAvailable: true,
      intro: `${NOT_THE_VIDEO}. ${CANNOT_SEE_VIDEO}${DOWNLOAD}`,
    },
    {
      framesFollow: true,
      downloadAvailable: true,
      intro: `${NOT_THE_VIDEO}, and still frames sampled from the video follow this result. ${CANNOT_SEE}${DOWNLOAD}`,
    },
  ])(
    "frames $framesFollow, download $downloadAvailable",
    ({ framesFollow, downloadAvailable, intro }) => {
      expect(
        videoViewHeader({ ...HEADER_BASE, transcript: "ready", framesFollow, downloadAvailable }),
      ).toBe([intro, details("ready")].join("\n"));
    },
  );

  it("shows the range, an unknown duration and a sanitised file name", () => {
    expect(
      videoViewHeader({
        ...HEADER_BASE,
        fileName: 'say "hi"\nnow.mov',
        durationMs: Option.none(),
        transcript: "ready",
        framesFollow: false,
        downloadAvailable: false,
        range: Option.some({ fromMs: 60_000, toMs: Option.some(3_723_000) }),
      }),
    ).toBe(
      [
        `${NOT_THE_VIDEO}. ${CANNOT_SEE_VIDEO}`,
        "Video: \"say 'hi' now.mov\" asset:asset-1",
        "Duration: unknown",
        "Transcript: ready",
        "Showing: 1:00 to 1:02:03",
        CITE,
      ].join("\n"),
    );
  });

  it("shows an open-ended range without an end", () => {
    expect(
      videoViewHeader({
        ...HEADER_BASE,
        transcript: "ready",
        framesFollow: false,
        downloadAvailable: false,
        range: Option.some({ fromMs: 60_000, toMs: Option.none() }),
      }),
    ).toContain("\nShowing: from 1:00\n");
  });
});

describe("transcriptTruncationFooter", () => {
  it("points at fromSeconds and DownloadAsset when a download is available", () => {
    expect(
      transcriptTruncationFooter({
        truncatedAtMs: 40_500,
        durationMs: Option.some(60_000),
        downloadAvailable: true,
      }),
    ).toBe(
      "[Transcript truncated at 0:40 of 1:00. Call ViewAsset with fromSeconds=40 to read on, or use DownloadAsset for the full video.]",
    );
  });

  it("omits DownloadAsset without a download and the total without a duration", () => {
    expect(
      transcriptTruncationFooter({
        truncatedAtMs: 83_000,
        durationMs: Option.none(),
        downloadAvailable: false,
      }),
    ).toBe("[Transcript truncated at 1:23. Call ViewAsset with fromSeconds=83 to read on.]");
  });
});
