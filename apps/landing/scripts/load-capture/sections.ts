import type { Page } from "@playwright/test";
import type { SectionCapture, SectionDefinition } from "./types.ts";
import { join } from "node:path";
import { SECTIONS } from "./probes.ts";
import { waitForSectionSettled } from "./settle.ts";

const DWELL_MS = 250;

const STEP_RATIO = 0.25;

const LEAD_RATIO = 0.9;

const geometryOf = (page: Page, selector: string) =>
  page.evaluate((target) => {
    const element = document.querySelector(target);
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    return {
      top: rect.top + window.scrollY,
      innerHeight: window.innerHeight,
      maxScroll: Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
    };
  }, selector);

const rectOf = (page: Page, selector: string) =>
  page.evaluate((target) => {
    const rect = document.querySelector(target)?.getBoundingClientRect();
    if (!rect) return null;
    return {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
    };
  }, selector);

const scrollTo = (page: Page, top: number) =>
  page.evaluate((value) => {
    window.scrollTo({ top: value, behavior: "instant" });
  }, top);

const stepsFor = (top: number, innerHeight: number, maxScroll: number) => {
  const lead = innerHeight * LEAD_RATIO;
  const step = innerHeight * STEP_RATIO;
  const count = Math.max(1, Math.ceil(lead / step));
  const offsets = Array.from({ length: count }, (_, index) => top - lead + index * step);
  return [...offsets, top].map((value) => Math.max(0, Math.min(maxScroll, Math.round(value))));
};

const snapshotPhase = (page: Page, phase: string) =>
  page.evaluate((value) => window.__loadCapture.snapshot(value), phase);

export interface SectionShotOptions {
  page: Page;
  selector: string;
  path: string;
}

const shootSection = async ({ page, selector, path }: SectionShotOptions) => {
  const rect = await rectOf(page, selector);
  if (!rect) return false;
  const x = Math.max(0, rect.x);
  const y = Math.max(0, rect.y);
  const width = Math.min(rect.x + rect.width, rect.innerWidth) - x;
  const height = Math.min(rect.y + rect.height, rect.innerHeight) - y;
  if (width < 2 || height < 2) return false;

  await page.screenshot({
    path,
    type: "png",
    clip: { x, y, width, height },
    caret: "hide",
    animations: "allow",
  });
  return true;
};

export interface SectionScrollOptions {
  page: Page;
  selector: string;
}

export const scrollToSectionTop = async ({ page, selector }: SectionScrollOptions) => {
  const geometry = await geometryOf(page, selector);
  if (!geometry) return false;

  for (const offset of stepsFor(geometry.top, geometry.innerHeight, geometry.maxScroll)) {
    await scrollTo(page, offset);
    await page.waitForTimeout(DWELL_MS);
  }
  return true;
};

export interface SectionCaptureOptions {
  page: Page;
  section: SectionDefinition;
  sectionsDir: string;
  quietMs: number;
}

const captureSection = async ({ page, section, sectionsDir, quietMs }: SectionCaptureOptions) => {
  const capture: SectionCapture = {
    id: section.id,
    enteredAtMs: null,
    settledAtMs: null,
    settleTimedOut: false,
    shots: [],
  };
  const geometry = await geometryOf(page, section.selector);
  if (!geometry) return capture;

  for (const offset of stepsFor(geometry.top, geometry.innerHeight, geometry.maxScroll)) {
    await scrollTo(page, offset);
    await page.waitForTimeout(DWELL_MS);
    const rect = await rectOf(page, section.selector);
    if (capture.enteredAtMs !== null || !rect || rect.y >= rect.innerHeight) continue;

    const file = `${section.id}-entered.png`;
    const entered = await shootSection({
      page,
      selector: section.selector,
      path: join(sectionsDir, file),
    });
    const rows = await snapshotPhase(page, `section:${section.id}:entered`);
    capture.enteredAtMs = rows[0]?.at ?? null;
    if (entered) capture.shots.push(file);
  }

  capture.settleTimedOut = await waitForSectionSettled({ page, quietMs });
  const file = `${section.id}-settled.png`;
  const settled = await shootSection({
    page,
    selector: section.selector,
    path: join(sectionsDir, file),
  });
  const rows = await snapshotPhase(page, `section:${section.id}:settled`);
  capture.settledAtMs = rows[0]?.at ?? null;
  if (settled) capture.shots.push(file);
  return capture;
};

export interface SectionWalkOptions {
  page: Page;
  sectionsDir: string;
  quietMs: number;
}

export const walkSections = async ({ page, sectionsDir, quietMs }: SectionWalkOptions) => {
  const captures: SectionCapture[] = [];
  for (const section of SECTIONS) {
    captures.push(await captureSection({ page, section, sectionsDir, quietMs }));
  }
  return captures;
};
