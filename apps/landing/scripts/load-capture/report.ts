import type { FrameRecord, LoadSummary } from "./types.ts";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

const ms = (value: number | null) => (value === null ? "n/a" : `${Math.round(value)}ms`);

const frameFile = (frames: FrameRecord[], index: number | null) =>
  index === null ? "n/a" : `frames/${frames.find((frame) => frame.index === index)?.file ?? "?"}`;

export interface ReportOptions {
  runDir: string;
  summary: LoadSummary;
  frames: FrameRecord[];
  sheets: string[];
  command: string;
}

export const writeRunIndex = async ({
  runDir,
  summary,
  frames,
  sheets,
  command,
}: ReportOptions) => {
  const { run, timings, cls, fonts } = summary;
  const fallback = Object.entries(summary.frames.fallbackFontFrames);
  const lines = [
    `# ${run.label}: ${run.viewport} ${run.cache} at ${run.at}`,
    "",
    `Origin \`${run.origin}\`, throttle ${run.throttle}, cpu x${run.cpu}, repeat ${run.repeat}, started ${run.startedAt}.`,
    `Browser ${run.browserVersion}. Reproduce with:`,
    "",
    "```",
    command,
    "```",
    "",
    "## Timings",
    "",
    "| metric | value |",
    "| --- | --- |",
    `| first paint | ${ms(timings.firstPaintMs)} |`,
    `| first contentful paint | ${ms(timings.fcpMs)} |`,
    `| largest contentful paint | ${ms(timings.lcpMs)} |`,
    `| DOM content loaded | ${ms(timings.domContentLoadedMs)} |`,
    `| load | ${ms(timings.loadMs)} |`,
    `| hydration start | ${ms(timings.hydrationStartMs)} |`,
    `| dither resolved | ${ms(timings.ditherResolvedMs)} |`,
    `| waitlist count resolved | ${ms(timings.remoteSettledMs)} |`,
    `| settled | ${ms(timings.settledMs)} |`,
    `| settle timed out | ${timings.settleTimedOut} |`,
    "",
    "## Layout shift",
    "",
    `Total ${cls.total}, preHydration ${cls.byPhase.preHydration}, hydrationToFonts ${cls.byPhase.hydrationToFonts}, postFonts ${cls.byPhase.postFonts}.`,
    "",
    "| source | count | value | max delta |",
    "| --- | --- | --- | --- |",
    ...cls.bySource
      .slice(0, 12)
      .map(
        (source) =>
          `| \`${source.path}\` | ${source.count} | ${source.value} | ${source.maxDelta} |`,
      ),
    "",
    "## Fonts",
    "",
    `preloadMatchedFontFaceUrl: ${fonts.preloadMatchedFontFaceUrl}`,
    "",
    "| probe | applied | frames in fallback |",
    "| --- | --- | --- |",
    ...fallback.map(
      ([probeId, indices]) =>
        `| ${probeId} | ${ms(fonts.appliedMs[probeId] ?? null)} | ${indices.length} |`,
    ),
    "",
    "| subset | delivery | transfer | end |",
    "| --- | --- | --- | --- |",
    ...fonts.subsets.map(
      (subset) =>
        `| ${subset.url.split("/").at(-1)} | ${subset.deliveryType || "network"} | ${subset.transferSize} | ${ms(subset.endMs)} |`,
    ),
    "",
    "## Frames",
    "",
    `${summary.frames.total} frames from ${ms(summary.frames.firstMs)} to ${ms(summary.frames.lastMs)}.`,
    "",
    `- first content frame: \`${frameFile(frames, summary.frames.firstContentFrame)}\``,
    `- first frame matching settled: \`${frameFile(frames, summary.frames.firstFrameMatchingSettled)}\``,
    `- frames differing from settled: ${summary.frames.framesDifferingFromSettled}`,
    `- frames differing in text regions: ${summary.frames.framesDifferingInTextRegions}`,
    `- contact sheets: ${sheets.map((sheet) => `\`sheets/${sheet}\``).join(", ") || "none"}`,
    "",
    "## Probe drift",
    "",
    summary.probeDrift.length === 0
      ? "No probe drift between phases."
      : [
          "| probe | property | from phase | to phase | from | to |",
          "| --- | --- | --- | --- | --- | --- |",
          ...summary.probeDrift
            .slice(0, 40)
            .map(
              (drift) =>
                `| ${drift.probeId} | ${drift.property} | ${drift.fromPhase} | ${drift.toPhase} | ${drift.from} | ${drift.to} |`,
            ),
        ].join("\n"),
  ];

  if (summary.sections) {
    lines.push(
      "",
      "## Sections",
      "",
      "| section | entered frame | settled frame | cls | top source | shots |",
      "| --- | --- | --- | --- | --- | --- |",
      ...Object.entries(summary.sections).map(
        ([id, section]) =>
          `| ${id} | ${section.enteredFrame ?? "n/a"} | ${section.settledFrame ?? "n/a"} | ${section.cls} | \`${section.shiftSources[0]?.path ?? "none"}\` | ${section.shots.length} |`,
      ),
    );
  }

  lines.push(
    "",
    "## Files",
    "",
    "`run.json` options, page errors, console errors, asset hashes. `timeline.json` every recorded event.",
    "`summary.json` the numbers above. `frames/index.json` frame index, file, ms since navigation start.",
    "",
  );
  await writeFile(join(runDir, "INDEX.md"), lines.join("\n"));
};
