import type { Browser } from "@playwright/test";
import type { FrameRecord, FrameStat, ProbeSnapshot, RegionBand, SummaryFrames } from "./types.ts";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

export const DIFF_THRESHOLD = 8;

export const MATCH_RATIO = 0.005;

const SHEET_COLUMNS = 6;

const SHEET_ROWS = 6;

const CELL_WIDTH = 320;

const CELL_HEIGHT = 200;

const LABEL_HEIGHT = 20;

const round = (value: number) => Math.round(value * 100_000) / 100_000;

export interface RegionBandOptions {
  snapshots: ProbeSnapshot[];
  viewportHeight: number;
  rows: number;
  textProbeIds: string[];
}

export const regionBands = ({
  snapshots,
  viewportHeight,
  rows,
  textProbeIds,
}: RegionBandOptions): RegionBand[] =>
  snapshots.flatMap(({ probeId, rect }) => {
    if (!rect) return [];
    const clamp = (value: number) => Math.max(0, Math.min(rows, value));
    const rowStart = clamp(Math.floor(((rect[1] ?? 0) / viewportHeight) * rows));
    const rowEnd = clamp(Math.ceil((((rect[1] ?? 0) + (rect[3] ?? 0)) / viewportHeight) * rows));
    if (rowEnd <= rowStart) return [];
    return [{ id: probeId, rowStart, rowEnd, text: textProbeIds.includes(probeId) }];
  });

export interface FrameAnalysisOptions {
  browser: Browser;
  framesDir: string;
  sheetsDir: string;
  frames: FrameRecord[];
  columns: number;
  rows: number;
  regions: RegionBand[];
}

export const analyseFrames = async ({
  browser,
  framesDir,
  sheetsDir,
  frames,
  columns,
  rows,
  regions,
}: FrameAnalysisOptions) => {
  const settledFrame = frames.at(-1);
  if (!settledFrame) return { stats: [] as FrameStat[], sheets: [] as string[] };

  const context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  const page = await context.newPage();
  await page.route("http://frames.local/**", (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    return name === "index.html"
      ? route.fulfill({ contentType: "text/html", body: "<!doctype html><meta charset=utf-8>" })
      : route.fulfill({ contentType: "image/png", path: join(framesDir, name) });
  });
  await page.goto("http://frames.local/index.html");

  const stats = await page.evaluate(
    async (input) => {
      const load = async (name: string) => {
        const response = await fetch(`http://frames.local/${name}`);
        const bitmap = await createImageBitmap(await response.blob());
        const canvas = new OffscreenCanvas(input.columns, input.rows);
        const context2d = canvas.getContext("2d", { willReadFrequently: true });
        if (!context2d) throw new Error("OffscreenCanvas 2d context unavailable");
        context2d.imageSmoothingQuality = "high";
        context2d.drawImage(bitmap, 0, 0, input.columns, input.rows);
        bitmap.close();
        return context2d.getImageData(0, 0, input.columns, input.rows).data;
      };
      const settled = await load(input.settledName);
      const cells = [...Array(input.columns * input.rows).keys()];
      const bands = input.regions.map((region) => ({
        id: region.id,
        cells: cells.filter((cell) => {
          const row = Math.floor(cell / input.columns);
          return row >= region.rowStart && row < region.rowEnd;
        }),
      }));
      const measured = [];
      for (const frame of input.frames) {
        const pixels = await load(frame);
        const delta = (cell: number) =>
          (Math.abs(pixels[cell * 4] - settled[cell * 4]) +
            Math.abs(pixels[cell * 4 + 1] - settled[cell * 4 + 1]) +
            Math.abs(pixels[cell * 4 + 2] - settled[cell * 4 + 2])) /
          3;
        const changed = cells.filter((cell) => delta(cell) > input.threshold).length;
        measured.push({
          diffRatio: changed / cells.length,
          meanDelta: cells.reduce((sum, cell) => sum + delta(cell), 0) / cells.length,
          regions: Object.fromEntries(
            bands.map((band) => [
              band.id,
              band.cells.filter((cell) => delta(cell) > input.threshold).length /
                Math.max(1, band.cells.length),
            ]),
          ),
        });
      }
      return measured;
    },
    {
      columns,
      rows,
      regions,
      threshold: DIFF_THRESHOLD,
      settledName: settledFrame.file,
      frames: frames.map((frame) => frame.file),
    },
  );

  const measurements = frames.map((frame, position) => ({
    index: frame.index,
    diffRatio: round(stats[position]?.diffRatio ?? 1),
    meanDelta: round(stats[position]?.meanDelta ?? 255),
    regions: Object.fromEntries(
      Object.entries(stats[position]?.regions ?? {}).map(([id, ratio]) => [id, round(ratio)]),
    ),
  })) satisfies FrameStat[];

  const perSheet = SHEET_COLUMNS * SHEET_ROWS;
  const sheetCount = Math.ceil(frames.length / perSheet);
  const dataUrls = await page.evaluate(
    async (input) => {
      const urls: string[] = [];
      for (const sheet of input.sheets) {
        const canvas = new OffscreenCanvas(
          input.columns * input.cellWidth,
          input.rows * (input.cellHeight + input.labelHeight),
        );
        const context2d = canvas.getContext("2d");
        if (!context2d) throw new Error("OffscreenCanvas 2d context unavailable");
        context2d.fillStyle = "#0b0b0d";
        context2d.fillRect(0, 0, canvas.width, canvas.height);
        for (const [position, cell] of sheet.entries()) {
          const x = (position % input.columns) * input.cellWidth;
          const y = Math.floor(position / input.columns) * (input.cellHeight + input.labelHeight);
          const response = await fetch(`http://frames.local/${cell.file}`);
          const bitmap = await createImageBitmap(await response.blob());
          context2d.drawImage(bitmap, x, y, input.cellWidth, input.cellHeight);
          bitmap.close();
          context2d.fillStyle = "#e8e8ea";
          context2d.font = "12px ui-monospace, monospace";
          context2d.fillText(cell.label, x + 6, y + input.cellHeight + 14);
        }
        const blob = await canvas.convertToBlob({ type: "image/png" });
        urls.push(
          await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.readAsDataURL(blob);
          }),
        );
      }
      return urls;
    },
    {
      columns: SHEET_COLUMNS,
      rows: SHEET_ROWS,
      cellWidth: CELL_WIDTH,
      cellHeight: CELL_HEIGHT,
      labelHeight: LABEL_HEIGHT,
      sheets: Array.from({ length: sheetCount }, (_, sheet) =>
        frames.slice(sheet * perSheet, sheet * perSheet + perSheet).map((frame) => ({
          file: frame.file,
          label: `#${frame.index} +${frame.msSinceNavStart}ms d=${measurements[frame.index]?.diffRatio ?? ""}`,
        })),
      ),
    },
  );

  const sheets = await Promise.all(
    dataUrls.map(async (dataUrl, position) => {
      const file = `contact-${String(position).padStart(2, "0")}.png`;
      await writeFile(join(sheetsDir, file), Buffer.from(dataUrl.split(",")[1] ?? "", "base64"));
      return file;
    }),
  );

  await context.close();
  return { stats: measurements, sheets };
};

export interface FrameSummaryOptions {
  frames: FrameRecord[];
  stats: FrameStat[];
  regions: RegionBand[];
  fcpMs: number | null;
  fontApplied: Record<string, number | null>;
}

const FRAME_TIMESTAMP_TOLERANCE_MS = 16;

export const summariseFrames = ({
  frames,
  stats,
  regions,
  fcpMs,
  fontApplied,
}: FrameSummaryOptions): SummaryFrames => {
  const byIndex = new Map(stats.map((stat) => [stat.index, stat]));
  const contentFrames = frames.filter(
    (frame) =>
      fcpMs !== null && frame.msSinceNavStart >= Math.floor(fcpMs) - FRAME_TIMESTAMP_TOLERANCE_MS,
  );
  const textRegions = regions.filter((region) => region.text).map((region) => region.id);
  const textRatio = (index: number) => {
    const stat = byIndex.get(index);
    return Math.max(0, ...textRegions.map((id) => stat?.regions[id] ?? 0));
  };
  const quietFrom = (id: string) => {
    const noisy = contentFrames.filter(
      (frame) => (byIndex.get(frame.index)?.regions[id] ?? 0) >= MATCH_RATIO,
    );
    const last = noisy.at(-1);
    if (!last) return contentFrames[0]?.index ?? null;
    return contentFrames.find((frame) => frame.index > last.index)?.index ?? null;
  };

  return {
    total: frames.length,
    firstMs: frames[0]?.msSinceNavStart ?? null,
    lastMs: frames.at(-1)?.msSinceNavStart ?? null,
    firstContentFrame: contentFrames[0]?.index ?? null,
    firstFrameMatchingSettled:
      contentFrames.find((frame) => (byIndex.get(frame.index)?.diffRatio ?? 1) < MATCH_RATIO)
        ?.index ?? null,
    framesDifferingFromSettled: contentFrames.filter(
      (frame) => (byIndex.get(frame.index)?.diffRatio ?? 1) >= MATCH_RATIO,
    ).length,
    framesDifferingInTextRegions: contentFrames.filter(
      (frame) => textRatio(frame.index) >= MATCH_RATIO,
    ).length,
    fallbackFontFrames: Object.fromEntries(
      Object.entries(fontApplied).map(([probeId, appliedMs]) => [
        probeId,
        contentFrames
          .filter((frame) => appliedMs === null || frame.msSinceNavStart < appliedMs)
          .map((frame) => frame.index),
      ]),
    ),
    regionQuietFrom: Object.fromEntries(regions.map((region) => [region.id, quietFrom(region.id)])),
  };
};
