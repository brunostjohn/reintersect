import { type BrowserContext, expect, type TestInfo } from "@playwright/test";
import { Schema } from "effect";
import { waitForCircleSidebar } from "$e2e/fixtures/circles";
import { test } from "$e2e/fixtures/users";

const SourceMap = Schema.Struct({
  sources: Schema.Array(Schema.String),
  sourceRoot: Schema.optional(Schema.String),
});

interface CaptureOptions {
  readonly context: BrowserContext;
  readonly testInfo: TestInfo;
  readonly preferences: boolean;
}

const capture = async ({ context, testInfo, preferences }: CaptureOptions) => {
  const page = await context.newPage();
  await page.coverage.startJSCoverage({ resetOnNavigation: false });
  await page.coverage.startCSSCoverage({ resetOnNavigation: false });

  try {
    await page.goto("/", { waitUntil: "load" });
    await waitForCircleSidebar(page);
    if (preferences) {
      await page.keyboard.press("ControlOrMeta+Comma");
      await expect(page).toHaveURL("/settings");
      await page.goto("/settings/preferences", { waitUntil: "load" });
      await expect(page.getByRole("heading", { name: "Preferences" })).toBeVisible();
      await page.getByRole("combobox", { name: "Interface theme" }).click();
      await expect(page.getByRole("option", { name: "Dark", exact: true })).toBeVisible();
      await page.keyboard.press("Escape");
    }
  } finally {
    const javascript = await page.coverage.stopJSCoverage();
    const css = await page.coverage.stopCSSCoverage();
    const { origin } = new URL(page.url());
    const assets = [
      ...javascript
        .filter((entry) => entry.functions.some((fn) => fn.ranges.some((range) => range.count > 0)))
        .map((entry) => ({ kind: "javascript", url: entry.url, text: entry.source ?? "" })),
      ...css
        .filter((entry) => entry.ranges.length)
        .map((entry) => ({ kind: "css", url: entry.url, text: entry.text ?? "" })),
    ];
    const mapped = await Promise.all(
      assets.map(async (asset) => {
        const reference = /sourceMappingURL=([^\s*]+)/.exec(asset.text)?.[1];
        const gap = (reason: string) => ({
          kind: asset.kind,
          url: asset.url,
          sources: [],
          gap: reason,
        });
        if (!reference) return gap("missing source map reference");
        if (!asset.url.startsWith(`${origin}/`)) return gap("external or anonymous asset");
        if (reference.startsWith("data:")) return gap("inline source map not inspected");

        const mapUrl = new URL(reference, asset.url);
        if (mapUrl.origin !== origin) return gap("external source map");

        const response = await context.request.get(mapUrl.toString());
        if (!response.ok()) return gap(`source map HTTP ${response.status()}`);

        const decoded = Schema.decodeUnknownEither(Schema.parseJson(SourceMap))(
          await response.text(),
        );
        if (decoded._tag === "Left") return gap("unrecognized source map");

        return {
          kind: asset.kind,
          url: asset.url,
          sources: decoded.right.sources.map(
            (source) => `${decoded.right.sourceRoot ?? ""}${source}`,
          ),
          gap: null,
        };
      }),
    );
    const sources = [...new Set(mapped.flatMap((asset) => asset.sources))].sort();
    const gaps = mapped.filter((asset) => asset.gap !== null);
    const report = {
      testId: testInfo.testId,
      title: testInfo.title,
      granularity: "All sources in used asset maps; over-selects within shared bundles",
      limitations: [
        "Only this page is tracked",
        "Other actors and popups are not tracked",
        "Dynamic styles without source URLs are absent",
        "Browser coverage excludes backend execution",
        "Missing maps and newly introduced code cannot justify skipping",
      ],
      javascriptAssets: javascript.length,
      cssAssets: css.length,
      candidateSources: sources,
      gaps,
    };
    await testInfo.attach("source-candidates", {
      body: JSON.stringify(report, null, 2),
      contentType: "application/json",
    });
    await page.close();
  }
};

test("home source candidates", async ({ adminContext }, testInfo) => {
  await capture({ context: adminContext, testInfo, preferences: false });
});

test("preferences source candidates after navigation", async ({ adminContext }, testInfo) => {
  await capture({ context: adminContext, testInfo, preferences: true });
});
