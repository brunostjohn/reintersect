import { writeFile } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";
import { attachFile, test as base, createCircle, fillEditor, shortId } from "$e2e/fixtures";

const SOURCE_WIDTH = 1600;
const SOURCE_HEIGHT = 900;
const VARIANT_SRC_PATTERN = /\/asset\/image\/([a-z0-9]+)\/[^?]+\?w=(\d+)&f=(avif|webp)$/i;

const renderPng = (page: Page) =>
  page.evaluate(
    ({ width, height }) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas 2D context is unavailable");

      const gradient = context.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, "#0ea5e9");
      gradient.addColorStop(1, "#f97316");
      context.fillStyle = gradient;
      context.fillRect(0, 0, width, height);
      context.fillStyle = "#f8fafc";
      context.font = "bold 160px sans-serif";
      context.fillText("variants", 120, height / 2);

      return canvas.toDataURL("image/png").replace(/^data:image\/png;base64,/, "");
    },
    { width: SOURCE_WIDTH, height: SOURCE_HEIGHT },
  );

const srcsetEntries = (srcset: string | null) =>
  (srcset ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .map((entry) => {
      const [url = "", descriptor = ""] = entry.split(/\s+/);
      const match = VARIANT_SRC_PATTERN.exec(url);
      return {
        width: Number(match?.[2]),
        format: match?.[3],
        descriptor: Number.parseInt(descriptor, 10),
      };
    });

const test = base.extend<{ circle: string }>({
  circle: async ({ workspaceActors }, use) => {
    const { slug, deleteCircle } = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    try {
      await use(slug);
    } finally {
      await deleteCircle();
    }
  },
});

test.describe("Image variants", () => {
  test("uploaded post image serves a responsive ladder from worker-rendered variants", async ({
    adminPage,
    circle,
  }, testInfo) => {
    test.setTimeout(180_000);

    await adminPage.goto(`/circles/${circle}`, { waitUntil: "load" });

    const fileName = `variants-${shortId()}.png`;
    const imagePath = testInfo.outputPath(fileName);
    await writeFile(imagePath, Buffer.from(await renderPng(adminPage), "base64"));

    await expect(adminPage.getByTestId("circleComposerButton")).toBeVisible();
    await adminPage.getByTestId("circleComposerButton").click();
    const dialog = adminPage.getByRole("dialog");
    await dialog.waitFor();

    await fillEditor({
      locator: adminPage.getByTestId("titleEditor"),
      text: `Image Variants ${shortId()}`,
    });

    const attachButton = dialog.getByRole("button", { name: /Attach/ });
    await attachFile({ page: adminPage, filePath: imagePath, attachButton });
    await expect(dialog.getByRole("img", { name: fileName })).not.toHaveAttribute("src", /^blob:/, {
      timeout: 30_000,
    });

    const submitBtn = dialog.getByRole("button", { name: /^Post$/ });
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();

    await expect(adminPage).toHaveURL(new RegExp(`.+/circles/${circle}/conversation/.+`));

    const postView = adminPage.locator("svelte=PostView");
    const picture = postView.locator("picture").filter({
      has: adminPage.getByRole("img", { name: fileName }),
    });
    const image = picture.getByRole("img", { name: fileName });
    await expect(image).toBeVisible({ timeout: 30_000 });
    await expect(image).toHaveAttribute("loading", "lazy");
    await expect(image).toHaveAttribute("src", VARIANT_SRC_PATTERN);

    const src = (await image.getAttribute("src")) ?? "";
    const srcMatch = VARIANT_SRC_PATTERN.exec(src);
    expect(srcMatch?.[3]).toBe("webp");
    const fileUploadId = srcMatch?.[1] ?? "";

    for (const [type, format] of [
      ["image/avif", "avif"],
      ["image/webp", "webp"],
    ] as const) {
      const entries = srcsetEntries(
        await picture.locator(`source[type="${type}"]`).getAttribute("srcset"),
      );
      const widths = entries.map((entry) => entry.width);

      expect(entries.length).toBeGreaterThan(1);
      expect(entries.every((entry) => entry.format === format)).toBe(true);
      expect(entries.every((entry) => entry.width === entry.descriptor)).toBe(true);
      expect(widths).toEqual([...widths].sort((a, b) => a - b));
      expect(new Set(widths).size).toBe(widths.length);
      expect(widths).toContain(768);
    }

    const variantUrl = new URL(src);
    variantUrl.searchParams.set("w", "768");
    variantUrl.searchParams.set("f", "webp");
    const jsonUrl = new URL(variantUrl);
    jsonUrl.searchParams.set("redirect", "false");

    const firstRedirect = await adminPage.request.get(variantUrl.href, { maxRedirects: 0 });
    expect(firstRedirect.status()).toBe(302);
    const firstLocation = firstRedirect.headers().location ?? "";
    const firstCacheControl = firstRedirect.headers()["cache-control"] ?? "";
    const caughtPending = !firstLocation.includes(`/variants/${fileUploadId}/`);
    testInfo.annotations.push({
      type: "pending-302",
      description: caughtPending ? firstCacheControl : "transform finished before first request",
    });
    if (caughtPending) {
      expect(firstCacheControl).toContain("no-store");
      expect(firstCacheControl).not.toContain("max-age");
    }

    await expect
      .poll(
        async () => {
          const response = await adminPage.request.get(jsonUrl.href);
          if (!response.ok()) return { status: response.status() };
          return (await response.json()) as { url: string; pending: boolean };
        },
        { timeout: 90_000, intervals: [1000, 2000, 3000] },
      )
      .toMatchObject({ pending: false });

    const completed = (await (await adminPage.request.get(jsonUrl.href)).json()) as {
      url: string;
      pending: boolean;
    };
    expect(new URL(completed.url).pathname).toContain(`/variants/${fileUploadId}/w768.webp`);

    const completedRedirect = await adminPage.request.get(variantUrl.href, { maxRedirects: 0 });
    expect(completedRedirect.status()).toBe(302);
    expect(completedRedirect.headers().location ?? "").toContain(
      `/variants/${fileUploadId}/w768.webp`,
    );
    const completedCacheControl = completedRedirect.headers()["cache-control"] ?? "";
    expect(completedCacheControl).toContain("max-age");
    expect(completedCacheControl).not.toContain("no-store");

    await adminPage.reload({ waitUntil: "load" });

    const reloadedImage = adminPage
      .locator("svelte=PostView")
      .locator("picture")
      .getByRole("img", { name: fileName });
    await expect(reloadedImage).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(
        () =>
          reloadedImage.evaluate((element: HTMLImageElement) => ({
            loaded: element.complete && element.naturalWidth > 0,
            currentSrc: element.currentSrc,
          })),
        { timeout: 30_000 },
      )
      .toMatchObject({
        loaded: true,
        currentSrc: expect.stringMatching(
          new RegExp(`/asset/image/${fileUploadId}/[^?]+\\?w=\\d+&f=(avif|webp)$`),
        ),
      });
  });
});
