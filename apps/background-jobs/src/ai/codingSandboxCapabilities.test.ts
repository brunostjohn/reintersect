import { describe, expect, it } from "vitest";
import { SANDBOX_IMAGE_MANIFEST } from "#services/codingSandboxImage";
import { SANDBOX_CAPABILITIES_SECTION } from "./codingSandboxCapabilities";

const flattened = SANDBOX_CAPABILITIES_SECTION.replace(/\s+/g, " ");

describe("SANDBOX_CAPABILITIES_SECTION", () => {
  it("renders the manifest's tool versions, fonts, and Playwright paths", () => {
    expect(flattened).toContain("## Your sandbox");
    expect(flattened).toContain(
      `node ${SANDBOX_IMAGE_MANIFEST.tools.node}, pnpm ${SANDBOX_IMAGE_MANIFEST.tools.pnpm}`,
    );
    expect(flattened).toContain(`with python ${SANDBOX_IMAGE_MANIFEST.tools.python} and Pillow`);
    expect(flattened).toContain(
      "rg, fd, bat, shellcheck, yq, htop, strace, gh, jq, tmux, git-lfs, imagemagick, ffmpeg",
    );
    expect(flattened).toContain(`the ${SANDBOX_IMAGE_MANIFEST.fonts.join(", ")} fonts`);
    expect(flattened).toContain(
      `A headless Chromium (Playwright ${SANDBOX_IMAGE_MANIFEST.playwright.version}) is installed`,
    );
    expect(flattened).toContain(
      `imports Playwright from \`${SANDBOX_IMAGE_MANIFEST.playwright.packagePath}\``,
    );
    expect(flattened).toContain(
      `shared browsers at \`${SANDBOX_IMAGE_MANIFEST.playwright.browsersPath}\``,
    );
  });

  it("tells the model which sandbox services are already running", () => {
    expect(flattened).toContain("user `reintersect` in the docker group (docker needs no sudo)");
    expect(flattened).toContain(
      "`REINTERSECT=1` and `REINTERSECT_SANDBOX=1` are set in the environment",
    );
    expect(flattened).toContain("`dockerd` is started for you on every turn");
    expect(flattened).toContain("Never install or restart these yourself");
    expect(flattened).toContain("apt is still available for anything else");
  });

  it("documents the screenshot workflow the CaptureScreenshot tool supports", () => {
    expect(flattened).toContain("pass `previewId` and a `path` to capture a running preview");
    expect(flattened).toContain("never a public preview URL");
    expect(flattened).toContain("at most 20 per call");
    expect(flattened).toContain("`storageStatePath` to open a page signed in");
    expect(flattened).toContain("Read `consoleErrors` before claiming a page works");
    expect(flattened).toContain("two or more inside `FileGallery`");
  });
});
