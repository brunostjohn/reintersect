import { shortId } from "$e2e/fixtures/shortId";
import {
  DISCUSSION_THREAD_URL,
  expect,
  expectNoBoundary,
  parkAtEnd,
  settleSurface,
  test,
} from "$e2e/fixtures/virtualLists";

test("a parked end anchor absorbs an arriving reply without churn", async ({ virtualContext }) => {
  test.setTimeout(150_000);
  const watcher = await virtualContext.newPage();
  await watcher.addInitScript(() => {
    const stats = { observe: 0, unobserve: 0, disconnect: 0 };
    Object.assign(window, { __roStats: stats });
    const Original = window.ResizeObserver;
    window.ResizeObserver = class CountingResizeObserver extends Original {
      observe(...args: Parameters<ResizeObserver["observe"]>) {
        stats.observe += 1;
        return super.observe(...args);
      }
      unobserve(...args: Parameters<ResizeObserver["unobserve"]>) {
        stats.unobserve += 1;
        return super.unobserve(...args);
      }
      disconnect() {
        stats.disconnect += 1;
        return super.disconnect();
      }
    };
  });
  await watcher.goto(DISCUSSION_THREAD_URL, { waitUntil: "load" });
  await settleSurface(watcher);

  await watcher.evaluate(() => {
    const flips: string[] = [];
    Object.assign(window, { __flips: flips });
    const isPlaceholder = (wrapper: Element) => {
      const child = wrapper.firstElementChild;
      if (!child) return true;
      return (
        child.getAttribute("aria-hidden") === "true" ||
        child.hasAttribute("data-zero-virtual-placeholder")
      );
    };
    const states = new WeakMap<Element, string>();
    const scan = () => {
      for (const wrapper of document.querySelectorAll("[data-vrow-key]")) {
        const now = isPlaceholder(wrapper) ? "placeholder" : "real";
        if (states.get(wrapper) === "real" && now === "placeholder") {
          flips.push(wrapper.getAttribute("data-vrow-key") ?? "?");
        }
        states.set(wrapper, now);
      }
    };
    scan();
    const main = document.getElementById("main-content");
    if (!main) throw new Error("main-content missing");
    new MutationObserver(scan).observe(main, { subtree: true, childList: true, attributes: true });
  });

  await parkAtEnd(watcher);
  await watcher.waitForTimeout(1500);

  const poster = await virtualContext.newPage();
  await poster.goto(DISCUSSION_THREAD_URL, { waitUntil: "load" });
  await settleSurface(poster);

  const baseline = await watcher.evaluate(() => {
    const stats = (window as unknown as { __roStats: Record<string, number> }).__roStats;
    const flips = (window as unknown as { __flips: string[] }).__flips;
    return {
      unobserve: stats.unobserve ?? 0,
      disconnect: stats.disconnect ?? 0,
      flips: flips.length,
    };
  });

  const stamp = `endpark-${shortId()}`;
  const editor = poster.locator(".ProseMirror[contenteditable=true]").last();
  await editor.click();
  await editor.pressSequentially(stamp, { delay: 15 });
  await poster.keyboard.press("Enter");
  await poster.waitForTimeout(800);
  const stillTyped = await editor.evaluate(
    (element, needle) => element.textContent?.includes(needle) === true,
    stamp,
  );
  if (stillTyped) await poster.keyboard.press("ControlOrMeta+Enter");

  await expect(watcher.locator("#main-content")).toContainText(stamp, { timeout: 15_000 });
  await watcher.waitForTimeout(2500);

  const after = await watcher.evaluate(() => {
    const stats = (window as unknown as { __roStats: Record<string, number> }).__roStats;
    const flips = (window as unknown as { __flips: string[] }).__flips;
    return {
      unobserve: stats.unobserve ?? 0,
      disconnect: stats.disconnect ?? 0,
      flips: flips.length,
    };
  });

  expect(after.flips - baseline.flips).toBe(0);
  expect(
    after.unobserve - baseline.unobserve + (after.disconnect - baseline.disconnect),
  ).toBeLessThanOrEqual(4);

  await expectNoBoundary(watcher);
});
