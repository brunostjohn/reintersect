import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { build } from "vite";

const LOAD_ORDERS = ["toaster-first", "mermaid-first"] as const;
type LoadOrder = (typeof LOAD_ORDERS)[number];
const ASSET_PREFIX = "/__toast-layout-assets/";

const buildFixture = async () => {
  const dashboardRoot = fileURLToPath(new URL("../", import.meta.url));
  const fixtureHtml = fileURLToPath(new URL("fixtures/update-toast-layout.html", import.meta.url));
  const sonnerEntry = fileURLToPath(
    new URL("components/ui/sonner/index.ts", import.meta.resolve("@reintersect/ui")),
  );
  const output = await build({
    root: dashboardRoot,
    base: ASSET_PREFIX,
    configFile: false,
    plugins: [svelte({ configFile: false })],
    resolve: { alias: { "@reintersect/ui": sonnerEntry } },
    build: {
      write: false,
      rollupOptions: { input: fixtureHtml },
    },
  });
  if (!("output" in output)) {
    throw new Error("Expected a single update toast fixture bundle");
  }
  const bundle = output;
  const files = new Map(
    bundle.output.map((item) => [
      item.fileName,
      {
        body: Buffer.from(item.type === "asset" ? item.source : item.code),
        contentType: item.fileName.endsWith(".css") ? "text/css" : "text/javascript",
      },
    ]),
  );
  const htmlFile = bundle.output.find(
    (item) => item.type === "asset" && item.fileName.endsWith(".html"),
  );
  if (htmlFile?.type !== "asset") {
    throw new Error("The update toast fixture HTML was not emitted");
  }

  return { files, html: Buffer.from(htmlFile.source).toString("utf8") };
};

const fixture = buildFixture();

const loadFixture = async (page: Page, order: LoadOrder) => {
  const bundle = await fixture;
  await page.route("**/__toast-layout-assets/**", async (route) => {
    const fileName = new URL(route.request().url()).pathname.slice(ASSET_PREFIX.length);
    const file = bundle.files.get(fileName);
    if (!file) {
      await route.fulfill({ status: 404 });
      return;
    }
    await route.fulfill({
      headers: { "content-type": file.contentType },
      body: file.body,
    });
  });
  await page.route("**/__toast-layout-test**", async (route) => {
    await route.fulfill({ contentType: "text/html", body: bundle.html });
  });

  await page.goto(`/__toast-layout-test?order=${order}`);
};

for (const order of LOAD_ORDERS) {
  test(`keeps update toast anchored on hover with ${order} styles`, async ({ page }) => {
    await loadFixture(page, order);

    await page.getByTestId("show-update").click();
    const updateToast = page.locator("[data-sonner-toast]").filter({ hasText: "Update available" });
    await expect(updateToast).toBeVisible();
    await expect(updateToast).toHaveAttribute("data-x-position", "right");

    const baseline = await updateToast.boundingBox();
    if (!baseline) {
      throw new Error("The update toast is missing its layout box");
    }

    for (const buttonLabel of ["Refresh", "Dismiss", "Refresh", "Dismiss"] as const) {
      await page.mouse.move(0, 0);
      await updateToast.hover();
      await expect(updateToast).toHaveAttribute("data-expanded", "true");
      await updateToast.getByRole("button", { name: buttonLabel, exact: true }).hover();
      const hoveredBox = await updateToast.boundingBox();
      if (!hoveredBox) {
        throw new Error("The hovered update toast is missing its layout box");
      }
      expect(Math.abs(hoveredBox.x - baseline.x)).toBeLessThanOrEqual(1);

      await page.mouse.move(0, 0);
      await expect(updateToast).toHaveAttribute("data-expanded", "false");
      const leftBox = await updateToast.boundingBox();
      if (!leftBox) {
        throw new Error("The update toast is missing its layout box after hover");
      }
      expect(Math.abs(leftBox.x - baseline.x)).toBeLessThanOrEqual(1);
    }
  });

  test(`fires update actions once with ${order} styles`, async ({ page }) => {
    await loadFixture(page, order);

    await page.getByTestId("show-update").click();
    const updateToast = page.locator("[data-sonner-toast]").filter({ hasText: "Update available" });
    const otherToast = page
      .locator("[data-sonner-toast]")
      .filter({ hasText: "Other position toast" });
    await expect(updateToast).toBeVisible();
    await expect(otherToast).toBeVisible();

    await updateToast.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect(page.getByTestId("refresh-count")).toHaveText("1");
    await expect(page.getByTestId("dismiss-count")).toHaveText("0");
    await expect(updateToast).toBeHidden();
    await expect(otherToast).toBeVisible();

    await page.getByTestId("show-update").click();
    await expect(updateToast).toBeVisible();
    await updateToast.getByRole("button", { name: "Dismiss", exact: true }).click();
    await expect(page.getByTestId("dismiss-count")).toHaveText("1");
    await expect(page.getByTestId("refresh-count")).toHaveText("1");
    await expect(updateToast).toBeHidden();
    await expect(otherToast).toBeVisible();
  });

  test(`keeps Mermaid expansion scoped with ${order} styles`, async ({ page }) => {
    await loadFixture(page, order);

    const mermaid = page.locator("[data-streamdown-mermaid] > [data-expanded]");
    await expect(mermaid).toHaveAttribute("data-expanded", "false");
    await mermaid.getByRole("button", { name: "Toggle expand" }).click();
    await expect(mermaid).toHaveAttribute("data-expanded", "true");
    await expect(mermaid).toHaveCSS("position", "fixed");
    await mermaid.getByRole("button", { name: "Toggle expand" }).click();
    await expect(mermaid).toHaveAttribute("data-expanded", "false");
    await expect(mermaid).not.toHaveCSS("position", "fixed");
  });
}
