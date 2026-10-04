// @vitest-environment jsdom

import type { ExternalReferenceDetails, ReferenceContextStatus } from "@reintersect/effect/schema";
import type { ConnectorRecordFixture } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
import type { ReferenceBlockAction, ReferenceContextData } from "./types";
import {
  ExternalReferenceRateLimited,
  ExternalReferenceUnavailable,
} from "@reintersect/effect/schema";
import { flushSync, mount, tick, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  connectorRecordOf,
  placeholderRecordOf,
  WEB_DETAILS_FAILED,
  WEB_DETAILS_HERO,
} from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
import { GITHUB_STORY_RUN } from "#svelte/nodes/externalReference/GithubStoryFixtures.ts";
import { referenceProviders } from "#svelte/nodes/externalReference/providers/index.ts";
import { referenceContextRow } from "#svelte/nodes/externalReference/referenceContextFixtures.ts";
import { LINEAR_STORY_ISSUE } from "#svelte/nodes/externalReference/storyFixtures.ts";
import { EMBED_YOUTUBE } from "#svelte/nodes/referenceBlock/embed/embedStoryFixtures.ts";
import BlockHarness from "./BlockHarness.test.svelte";

vi.mock("#svelte/readOnlyPresets/presets.ts", async () => {
  const { StarterKit } = await import("@tiptap/starter-kit");

  return { getReadOnlyPresetExtensions: () => [StarterKit] };
});
const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { blockUiStub } = await import("#svelte/nodes/referenceBlock/__test__/blockUiStub.ts");

    return blockUiStub();
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn, mergeProps } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn, mergeProps };
});
vi.mock("@reintersect/ui/relativeAge", async (importOriginal) => {
  const { relativeAge } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), relativeAge };
});
vi.mock("@reintersect/ui/attachments", async (importOriginal) => {
  const { syncShimmerPhase } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), syncShimmerPhase };
});
vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useIsPhone };
});
vi.mock("@reintersect/ui/useTimestamp", async (importOriginal) => {
  const { useTimestamp } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useTimestamp };
});
vi.mock("@reintersect/ui/components/BlobatarAvatar", async () => ({
  default: (await uiStubs()).BlobatarAvatar,
}));
vi.mock("@reintersect/ui/components/Button", async () => ({ default: (await uiStubs()).Button }));
vi.mock("@reintersect/ui/components/FacehashAvatar", async () => ({
  default: (await uiStubs()).FacehashAvatar,
}));
vi.mock("@reintersect/ui/components/Skeleton", async () => ({
  default: (await uiStubs()).Skeleton,
}));
vi.mock(
  "@reintersect/ui/components/DropdownContextMenu",
  async () => (await uiStubs()).DropdownContextMenu,
);
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("@sentry/svelte", () => ({ captureException: vi.fn() }));

const mounted: Array<ReturnType<typeof mount>> = [];

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const attrsOf = (details: ExternalReferenceDetails) => ({
  provider: details.provider,
  identifier: referenceProviders[details.provider].detailIdentity(details).identifier,
  url: details.url ?? "",
  title: null,
});

const adapterOf = (resolve: ExternalReferenceAdapter["resolve"]): ExternalReferenceAdapter => ({
  resolve,
  requestRefresh: () => Promise.resolve(),
  settingsHref: () => "/settings/workspace/integrations",
  accountSettingsHref: () => undefined,
  scopeKey: () => "reference-block-test",
});

interface RenderOptions {
  readonly details: ExternalReferenceDetails;
  readonly row?: ConnectorRecordFixture;
  readonly complete?: boolean;
  readonly adapter?: ExternalReferenceAdapter;
  readonly contexts?: ReadonlyArray<ReferenceContextData>;
  readonly editable?: boolean;
  readonly selected?: boolean;
  readonly variant?: "interactive" | "static";
  readonly onAction?: (action: ReferenceBlockAction) => void;
}

const render = ({ details, ...rest }: RenderOptions) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(
    mount(BlockHarness, {
      target,
      props: { attrs: attrsOf(details), orgId: `block-org-${crypto.randomUUID()}`, ...rest },
    }),
  );
  flushSync();

  return target;
};

const frameOf = (target: HTMLElement) =>
  target.querySelector<HTMLElement>('[data-type="referenceBlock"]');

const stateOf = (target: HTMLElement) =>
  target.querySelector("[data-reference-block-state]")?.getAttribute("data-reference-block-state");

const settle = async () => {
  await tick();
  await Promise.resolve();
  await Promise.resolve();
  flushSync();
};

describe("ReferenceBlock", () => {
  it("renders the skeleton while the record is loading", () => {
    const target = render({ details: LINEAR_STORY_ISSUE, complete: false });

    expect(stateOf(target)).toBe("loading");
  });

  it("renders the skeleton while details are fetched", async () => {
    const target = render({
      details: LINEAR_STORY_ISSUE,
      adapter: adapterOf(() => new Promise(() => undefined)),
    });
    await settle();

    expect(stateOf(target)).toBe("loading");
  });

  it("renders the removed state with a struck title and pill", () => {
    const target = render({
      details: LINEAR_STORY_ISSUE,
      row: connectorRecordOf(LINEAR_STORY_ISSUE, { goneAt: Date.now() }),
    });

    expect(stateOf(target)).toBe("removed");
    expect(target.querySelector(".line-through")?.textContent).toContain(LINEAR_STORY_ISSUE.title);
    expect(target.textContent).toContain("Removed");
  });

  it("renders the placeholder when only the reference is known", () => {
    const target = render({
      details: LINEAR_STORY_ISSUE,
      row: placeholderRecordOf(LINEAR_STORY_ISSUE),
    });

    expect(stateOf(target)).toBe("placeholder");
    expect(target.textContent).toContain("Details for this issue aren’t in yet.");
    expect(target.querySelector(`a[href="${LINEAR_STORY_ISSUE.url}"]`)?.textContent).toContain(
      LINEAR_STORY_ISSUE.identifier,
    );
  });

  it("renders the error with a retry when details fail", async () => {
    const resolve = vi.fn(() => Promise.reject(new ExternalReferenceUnavailable({ message: "x" })));
    const target = render({ details: LINEAR_STORY_ISSUE, adapter: adapterOf(resolve) });
    await settle();

    expect(stateOf(target)).toBe("error");
    expect(target.textContent).toContain("details didn’t load");

    const retry = Array.from(target.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "Try again",
    );
    retry?.click();
    await settle();

    expect(resolve).toHaveBeenCalledTimes(2);
  });

  it("renders the cooldown message during a provider rate limit", async () => {
    const limited = new ExternalReferenceRateLimited({
      message: "x",
      retryAt: Date.now() + 30_000,
    });
    const target = render({
      details: LINEAR_STORY_ISSUE,
      adapter: adapterOf(() => Promise.reject(limited)),
    });
    await settle();

    expect(stateOf(target)).toBe("error");
    expect(target.textContent).toContain("Try again in");
  });

  it("renders a failed web crawl as a bare link", () => {
    const target = render({
      details: WEB_DETAILS_FAILED,
      row: connectorRecordOf(WEB_DETAILS_FAILED),
    });
    const frame = frameOf(target);

    expect(frame?.classList.contains("reference-block")).toBe(false);
    expect(frame?.children).toHaveLength(1);
    expect(frame?.firstElementChild?.tagName).toBe("A");
    expect(frame?.firstElementChild?.getAttribute("href")).toBe(WEB_DETAILS_FAILED.url);
    expect(frame?.querySelector("[data-reference-block-body]")).toBeNull();
  });

  it("renders the ready block with header, title, body and footer", () => {
    const target = render({
      details: LINEAR_STORY_ISSUE,
      row: connectorRecordOf(LINEAR_STORY_ISSUE),
    });
    const frame = frameOf(target);

    expect(frame?.getAttribute("data-reference-block-branch")).toBe("ready");
    expect(frame?.getAttribute("data-provider")).toBe("linear");
    expect(frame?.getAttribute("data-identifier")).toBe("DEMO-123");
    expect(frame?.getAttribute("data-url")).toBe(LINEAR_STORY_ISSUE.url);
    expect(frame?.classList.contains("reference-block")).toBe(true);
    expect(frame?.querySelector("[data-reference-block-body]")).not.toBeNull();
    expect(target.querySelector(`a[href="${LINEAR_STORY_ISSUE.url}"]`)?.textContent).toContain(
      LINEAR_STORY_ISSUE.title,
    );
    expect(target.textContent).not.toContain("Open in Linear");
    expect(target.querySelector('[role="menuitem"]')).toBeNull();
  });

  it("marks the frame when selected", () => {
    const target = render({
      details: LINEAR_STORY_ISSUE,
      row: connectorRecordOf(LINEAR_STORY_ISSUE),
      selected: true,
    });

    expect(frameOf(target)?.classList.contains("ring-2")).toBe(true);
  });

  it("offers the block menu only when editable and reports each action", () => {
    const onAction = vi.fn<(action: ReferenceBlockAction) => void>();
    const target = render({
      details: LINEAR_STORY_ISSUE,
      row: connectorRecordOf(LINEAR_STORY_ISSUE),
      editable: true,
      onAction,
    });
    const items = Array.from(target.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));

    expect(items.map((item) => item.textContent?.trim())).toEqual([
      "Show as chip",
      "Show as link",
      "Refresh",
      "Copy link",
      "Remove",
    ]);
    expect(items.at(-1)?.getAttribute("data-destructive")).toBe("true");

    for (const item of items) item.click();

    expect(onAction.mock.calls.map(([action]) => action)).toEqual([
      "chip",
      "link",
      "refresh",
      "copy",
      "remove",
    ]);
  });

  it("shows the why line for a ready context row", () => {
    const target = render({
      details: WEB_DETAILS_HERO,
      row: connectorRecordOf(WEB_DETAILS_HERO),
      contexts: [referenceContextRow("ready", { quote: "Links become cards." })],
    });

    expect(target.textContent).not.toContain("Why it matters");
    expect(target.querySelector("[data-reference-why]")).not.toBeNull();
    expect(target.querySelector("[data-reference-quote]")?.textContent).toContain(
      "Links become cards.",
    );
    expect(target.querySelector("[data-excerpt-source]")).toBeNull();
  });

  it("lays a web page out as a card with the image flush in its own column", () => {
    const target = render({ details: WEB_DETAILS_HERO, row: connectorRecordOf(WEB_DETAILS_HERO) });
    const image = target.querySelector(
      '[data-web-card] [data-reference-block-aside] [data-layout="cover"] img',
    );

    expect(image).not.toBeNull();
    expect(target.querySelector("[data-reference-block-body]")).toBeNull();
    expect(target.textContent).toContain(WEB_DETAILS_HERO.host);
  });

  it.each([
    ["embed", EMBED_YOUTUBE],
    ["web card", WEB_DETAILS_HERO],
  ])("asks once for a fresh crawl when a stale %s scrolls into view", (_case, details) => {
    const observers: Array<IntersectionObserverStub> = [];

    class IntersectionObserverStub {
      readonly notify: (entries: ReadonlyArray<{ isIntersecting: boolean }>) => void;

      constructor(notify: IntersectionObserverStub["notify"]) {
        this.notify = notify;
        observers.push(this);
      }

      observe() {}
      disconnect() {}
    }

    vi.stubGlobal("IntersectionObserver", IntersectionObserverStub);
    const requestRefresh = vi.fn(() => Promise.resolve());
    const stale = {
      ...details,
      fetchedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString(),
    };
    render({
      details: stale,
      row: connectorRecordOf(stale),
      adapter: { ...adapterOf(() => new Promise(() => undefined)), requestRefresh },
    });

    expect(requestRefresh).not.toHaveBeenCalled();

    observers.forEach((observer) => {
      observer.notify([{ isIntersecting: true }]);
    });
    flushSync();

    expect(requestRefresh).toHaveBeenCalledOnce();
  });

  it.each<ReferenceContextStatus>(["pending", "skipped", "failed"])(
    "hides the why line for a %s context row",
    (status) => {
      const target = render({
        details: WEB_DETAILS_HERO,
        row: connectorRecordOf(WEB_DETAILS_HERO),
        contexts: [referenceContextRow(status, { line: "Should not show." })],
      });

      expect(target.querySelector("[data-reference-why]")).toBeNull();
      expect(target.textContent).not.toContain("Should not show.");
    },
  );

  it("ticks the live state line every second", () => {
    vi.useFakeTimers({ now: Date.parse("2026-09-25T10:00:00.000Z") });
    const running = {
      ...GITHUB_STORY_RUN,
      status: "in_progress",
      conclusion: null,
      completedAt: null,
      startedAt: "2026-09-25T09:59:55.000Z",
    } as const;
    const target = render({ details: running, row: connectorRecordOf(running) });
    const line = () => target.querySelector("[data-live]")?.textContent ?? "";

    expect(line()).toContain("CI running");
    expect(line()).toContain("· 5 s");

    vi.advanceTimersByTime(2000);
    flushSync();

    expect(line()).toContain("· 7 s");
  });

  it("renders the static block without menu or why line", () => {
    const target = render({
      details: WEB_DETAILS_HERO,
      row: connectorRecordOf(WEB_DETAILS_HERO),
      contexts: [referenceContextRow("ready")],
      variant: "static",
    });

    expect(frameOf(target)?.querySelector("[data-reference-block-body]")).not.toBeNull();
    expect(target.textContent).not.toContain("Why it matters");
    expect(target.querySelector('[role="menuitem"]')).toBeNull();
  });
});
