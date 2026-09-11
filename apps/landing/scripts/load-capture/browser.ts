import type { Browser, Page } from "@playwright/test";
import type { CaptureOptions, RecorderConfig } from "./types.ts";
import { chromium } from "@playwright/test";
import { THROTTLES, VIEWPORTS } from "./options.ts";
import { installLoadRecorder } from "./recorder.ts";

export const LAUNCH_ARGS = ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];

export const BLOCKED_URL_PATTERNS = [
  "*n.reintersect.com*",
  "*fonts.googleapis.com*",
  "*fonts.gstatic.com*",
  "*va.vercel-scripts.com*",
];

const GOOGLE_FONTS_PATTERNS = ["*fonts.googleapis.com*", "*fonts.gstatic.com*"];

export const blockedUrlPatterns = (options: CaptureOptions) =>
  options.allowGoogleFonts
    ? BLOCKED_URL_PATTERNS.filter((pattern) => !GOOGLE_FONTS_PATTERNS.includes(pattern))
    : BLOCKED_URL_PATTERNS;

const relaxPerformanceCaveat = () => {
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function relaxedGetContext(
    this: HTMLCanvasElement,
    type: string,
    attributes?: unknown,
  ) {
    const relaxed =
      type === "webgl2" && attributes && typeof attributes === "object"
        ? { ...attributes, failIfMajorPerformanceCaveat: false }
        : attributes;
    return Reflect.apply(original, this, [type, relaxed]);
  } as typeof original;
};

export const launchCaptureBrowser = () => chromium.launch({ headless: true, args: LAUNCH_ARGS });

export interface CapturePageOptions {
  browser: Browser;
  options: CaptureOptions;
  recorder: RecorderConfig;
}

export const createCapturePage = async ({ browser, options, recorder }: CapturePageOptions) => {
  const viewport = VIEWPORTS[options.viewport];
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.deviceScaleFactor,
    reducedMotion: "no-preference",
    colorScheme: "dark",
    serviceWorkers: "block",
  });
  await context.addInitScript(relaxPerformanceCaveat);
  await context.addInitScript(installLoadRecorder, recorder);

  const page = await context.newPage();
  const diagnostics = {
    pageErrors: [] as string[],
    consoleErrors: [] as string[],
    hydrationWarnings: 0,
  };
  page.on("pageerror", (error) => diagnostics.pageErrors.push(error.stack ?? String(error)));
  page.on("console", (message) => {
    const text = message.text();
    if (message.type() === "error") diagnostics.consoleErrors.push(text);
    if (/hydration/i.test(text)) diagnostics.hydrationWarnings += 1;
  });

  const client = await context.newCDPSession(page);
  await client.send("Page.enable");
  await client.send("Network.enable");
  await client.send("Network.setBlockedURLs", { urls: blockedUrlPatterns(options) });
  const throttle = THROTTLES[options.throttle];
  await client.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: throttle?.latency ?? 0,
    downloadThroughput: throttle?.download ?? -1,
    uploadThroughput: throttle?.upload ?? -1,
  });
  await client.send("Emulation.setCPUThrottlingRate", { rate: options.cpu });

  return { context, page, client, diagnostics, viewport };
};

export const readDocumentFacts = (page: Page, family: string) =>
  page.evaluate((targetFamily) => {
    const resolve = (url: string, base: string) => new URL(url, base).href;
    const absolute = (url: string) => resolve(url, document.baseURI);
    const rules = Array.from(document.styleSheets).flatMap((sheet) => {
      const base = sheet.href ?? document.baseURI;
      try {
        return Array.from(sheet.cssRules).flatMap((rule) =>
          rule instanceof CSSFontFaceRule
            ? [
                {
                  family: rule.style.getPropertyValue("font-family").replace(/["']/g, ""),
                  unicodeRange: rule.style.getPropertyValue("unicode-range"),
                  weight: rule.style.getPropertyValue("font-weight"),
                  style: rule.style.getPropertyValue("font-style"),
                  display: rule.style.getPropertyValue("font-display"),
                  urls: Array.from(
                    rule.style.getPropertyValue("src").matchAll(/url\(["']?([^"')]+)["']?\)/g),
                    (match) => resolve(match[1] ?? "", base),
                  ),
                },
              ]
            : [],
        );
      } catch (error) {
        return [
          {
            family: "unreadable",
            unicodeRange: String(error),
            weight: "",
            style: "",
            display: "",
            urls: [] as string[],
          },
        ];
      }
    });
    const preloadedFontUrls = Array.from(
      document.querySelectorAll('link[rel="preload"][as="font"]'),
      (link) => absolute(link.getAttribute("href") ?? ""),
    );
    const latin = rules.find(
      (rule) =>
        rule.family === targetFamily &&
        rule.unicodeRange.split(",").some((range) => /^\s*u\+0+-/i.test(range)),
    );
    const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    const navigation = performance.getEntriesByType("navigation").at(0) as
      | PerformanceNavigationTiming
      | undefined;
    const timing = (entry: PerformanceResourceTiming) => {
      const extended = entry as PerformanceResourceTiming & {
        deliveryType?: string;
        renderBlockingStatus?: string;
      };
      return {
        url: entry.name,
        startMs: entry.startTime,
        responseEndMs: entry.responseEnd,
        deliveryType: extended.deliveryType ?? "",
        renderBlocking: extended.renderBlockingStatus ?? null,
        transferSize: entry.transferSize,
      };
    };

    return {
      assetHashes: Array.from(
        document.querySelectorAll("script[src], link[href]"),
        (node) => node.getAttribute("src") ?? node.getAttribute("href") ?? "",
      ).filter((url) => url.includes("/_app/immutable/")),
      preloadedFontUrls,
      preloadMatchedFontFaceUrl:
        preloadedFontUrls.length > 0 &&
        latin !== undefined &&
        latin.urls.some((url) => preloadedFontUrls.includes(url)),
      fontFaceRules: rules,
      stylesheets: resources
        .filter((entry) => /\.css(\?|$)/.test(entry.name))
        .map((entry) => timing(entry)),
      fontResources: resources
        .filter((entry) => /\.(woff2?|ttf|otf)(\?|$)/.test(entry.name))
        .map((entry) => {
          const rule = rules.find((candidate) => candidate.urls.includes(entry.name));
          return {
            ...timing(entry),
            family: rule?.family ?? null,
            unicodeRange: rule?.unicodeRange ?? null,
            status: rule ? rule.display : null,
          };
        }),
      domContentLoadedMs: navigation?.domContentLoadedEventEnd ?? null,
      loadMs: navigation?.loadEventEnd ?? null,
    };
  }, family);
