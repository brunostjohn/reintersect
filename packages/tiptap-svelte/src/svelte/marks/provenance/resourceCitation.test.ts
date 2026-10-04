// @vitest-environment jsdom

import { type ComponentProps, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  connectorRecordOf,
  WEB_DETAILS_HERO,
} from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
import ResourceCitationHarness from "./ResourceCitationHarness.test.svelte";
import { resourcePartLabel } from "./resourceCitation";
import {
  CALL_CITATION_SOURCE,
  CALL_CITATION_UNKNOWN_SPEAKER_SOURCE,
  RESOURCE_CITATION_ISSUE,
  RESOURCE_CITATION_SOURCE,
  RESOURCE_CITATION_WEB_SOURCE,
} from "./resourceCitationFixtures";

const device = vi.hoisted(() => ({ phone: false }));

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { referenceUiStub } = await import(
      "#svelte/nodes/externalReference/__test__/referenceUiStub.ts"
    );

    return referenceUiStub(() => device.phone);
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn, mergeProps } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn, mergeProps };
});
vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useIsPhone };
});
vi.mock("@reintersect/ui/useTimestamp", async (importOriginal) => {
  const { useTimestamp } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useTimestamp };
});
vi.mock("@reintersect/ui/components/FacehashAvatar", async () => ({
  default: (await uiStubs()).FacehashAvatar,
}));
vi.mock("@reintersect/ui/components/Skeleton", async () => ({
  default: (await uiStubs()).Skeleton,
}));
vi.mock("@reintersect/ui/components/Drawer", async () => (await uiStubs()).Drawer);
vi.mock("@reintersect/ui/components/Popover", async () => (await uiStubs()).Popover);

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  device.phone = false;
});

const render = (props: ComponentProps<typeof ResourceCitationHarness>) => {
  const target = document.createElement("div");

  document.body.append(target);
  const component = mount(ResourceCitationHarness, { target, props });
  mounted.push(component);
  flushSync();

  return { component, target };
};

const pills = (target: HTMLElement) =>
  Array.from(target.querySelectorAll<HTMLElement>("span.tracking-wide")).map((pill) =>
    pill.textContent?.trim(),
  );

describe("resource citations", () => {
  it("renders a web citation through the web provider with its captured excerpt", () => {
    const { target } = render({
      source: RESOURCE_CITATION_WEB_SOURCE,
      row: connectorRecordOf(WEB_DETAILS_HERO),
    });

    expect(target.textContent).toContain(WEB_DETAILS_HERO.title);
    expect(target.textContent).toContain("Page content");
    expect(target.querySelector("mark")?.textContent).toBe(RESOURCE_CITATION_WEB_SOURCE.quote);
    expect(target.querySelector("a[target=_blank]")?.getAttribute("href")).toBe(
      WEB_DETAILS_HERO.url,
    );
    expect(pills(target)).toEqual([WEB_DETAILS_HERO.siteName]);
  });

  it("renders from the mark alone while the live record is still loading", () => {
    const { target } = render({ source: RESOURCE_CITATION_SOURCE, complete: false });

    expect(target.textContent).toContain(RESOURCE_CITATION_SOURCE.label);
    expect(target.textContent).toContain("Comment by Dana Whitfield");
    expect(target.querySelector("mark")?.textContent).toBe(RESOURCE_CITATION_SOURCE.quote);
    expect(target.textContent).toContain("Shared by Morgan Lee");
    expect(target.querySelector("a[target=_blank]")?.getAttribute("href")).toBe(
      RESOURCE_CITATION_SOURCE.part.url,
    );
    expect(pills(target)).toEqual([]);
  });

  it("renders the captured call speaker, time, quote, and versioned part link", () => {
    const { target } = render({ source: CALL_CITATION_SOURCE });

    expect(target.textContent).toContain(CALL_CITATION_SOURCE.label);
    expect(target.textContent).toContain("At 14:32 in the transcript");
    expect(target.textContent).toContain("Speaker: Avery Lane");
    expect(target.querySelector("mark")?.textContent).toBe(CALL_CITATION_SOURCE.quote);
    expect(target.querySelector("a[target=_blank]")?.getAttribute("href")).toBe(
      CALL_CITATION_SOURCE.part.url,
    );
    expect(target.querySelector("a[target=_blank]")?.getAttribute("aria-label")).toBe(
      "Open this moment in the call transcript, 14:32",
    );
  });

  it("labels a saved call segment with no captured speaker", () => {
    const { target } = render({ source: CALL_CITATION_UNKNOWN_SPEAKER_SOURCE });

    expect(target.textContent).toContain("Speaker: Unknown");
    expect(target.querySelector("mark")?.textContent).toBe(
      CALL_CITATION_UNKNOWN_SPEAKER_SOURCE.quote,
    );
    expect(target.querySelector("a[target=_blank]")?.getAttribute("href")).toBe(
      CALL_CITATION_UNKNOWN_SPEAKER_SOURCE.part.url,
    );
  });

  it.each([false, true])("keeps a call navigable without a part permalink (phone: %s)", (phone) => {
    device.phone = phone;
    const onNavigate = vi.fn();
    const { target } = render({
      source: {
        ...CALL_CITATION_SOURCE,
        part: { ...CALL_CITATION_SOURCE.part, url: null },
      },
      onNavigate,
    });
    const open = target.querySelector<HTMLAnchorElement>("a[target=_blank]");

    expect(open?.getAttribute("href")).toBe(CALL_CITATION_SOURCE.url);
    open?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(onNavigate).toHaveBeenCalledOnce();
  });

  it("takes the live title and state once the record arrives", () => {
    const { component, target } = render({ source: RESOURCE_CITATION_SOURCE, complete: false });

    component.deliver(connectorRecordOf(RESOURCE_CITATION_ISSUE, { title: "Renamed issue" }));
    flushSync();

    expect(target.textContent).toContain("Renamed issue");
    expect(target.textContent).not.toContain(RESOURCE_CITATION_SOURCE.label);
    expect(pills(target)).toEqual(["In Progress"]);
  });

  it("marks a removed resource and keeps the stored excerpt", () => {
    const { target } = render({
      source: RESOURCE_CITATION_SOURCE,
      row: connectorRecordOf(RESOURCE_CITATION_ISSUE, { goneAt: Date.now() }),
    });

    expect(pills(target)).toEqual(["Removed"]);
    expect(target.textContent).toContain("no longer available in Linear");
    expect(target.querySelector("mark")?.textContent).toBe(RESOURCE_CITATION_SOURCE.quote);
  });

  it("falls back from the part permalink to the live row and then the mark url", () => {
    const withoutPartUrl = {
      ...RESOURCE_CITATION_SOURCE,
      part: { ...RESOURCE_CITATION_SOURCE.part, url: null },
      url: "https://linear.app/acme/issue/REI-482?stored",
    };
    const live = render({
      source: withoutPartUrl,
      row: connectorRecordOf(RESOURCE_CITATION_ISSUE),
    });
    const stored = render({ source: withoutPartUrl });

    expect(live.target.querySelector("a[target=_blank]")?.getAttribute("href")).toBe(
      RESOURCE_CITATION_ISSUE.url,
    );
    expect(stored.target.querySelector("a[target=_blank]")?.getAttribute("href")).toBe(
      withoutPartUrl.url,
    );
  });

  it("omits the shared-by line for a resource linked only to the post", () => {
    const { target } = render({ source: { ...RESOURCE_CITATION_SOURCE, via: null } });

    expect(target.textContent).not.toContain("Shared by");
  });

  it("closes the popover when the phone open action is used", () => {
    device.phone = true;
    const onNavigate = vi.fn();
    const { target } = render({ source: RESOURCE_CITATION_SOURCE, onNavigate });

    const open = target.querySelector<HTMLAnchorElement>("a[target=_blank]");
    expect(open?.textContent?.trim()).toBe("Open");
    open?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

    expect(onNavigate).toHaveBeenCalledTimes(1);
  });
});

describe("captured rich context", () => {
  it.each([
    [
      "Before **ship on Friday** after checks. Later.",
      "ship on Friday** after checks.",
      "ship on Friday after checks.",
    ],
    ["Before `smoke tests` after checks.", "tests` after", "tests after"],
    [
      "Before [the smoke suite](https://example.com) after checks.",
      "smoke suite](https://example.com) after",
      "smoke suite after",
    ],
  ])(
    "highlights a partial Markdown quote inside its captured context: %s",
    (excerpt, quote, expected) => {
      const { target } = render({ source: { ...RESOURCE_CITATION_SOURCE, excerpt, quote } });
      expect(
        Array.from(target.querySelectorAll("mark"))
          .map((mark) => mark.textContent)
          .join(""),
      ).toBe(expected);
      expect(target.textContent).toContain("Before ");
      expect(target.querySelector("mark")?.parentElement?.textContent).toContain("after");
      expect(target.querySelector("mark")?.textContent).not.toContain("Before");
    },
  );

  it("keeps an old literal quote visible when it has no captured Markdown context", () => {
    const quote = '<meta name="robots" content="noindex">';
    const { target } = render({ source: { ...RESOURCE_CITATION_SOURCE, quote } });
    expect(target.querySelector("mark")?.textContent).toBe(quote);
    expect(target.querySelector("meta")).toBeNull();
  });

  it("keeps a literal HTML quote inside its captured fenced code", () => {
    const quote = '<meta name="robots" content="noindex">';
    const { target } = render({
      source: {
        ...RESOURCE_CITATION_SOURCE,
        quote,
        excerpt: `\x60\x60\x60html\n${quote}\n\x60\x60\x60`,
      },
    });
    expect(target.querySelector("mark")?.textContent).toBe(quote);
    expect(target.querySelector("code")?.textContent).toContain(quote);
    expect(target.querySelector("meta")).toBeNull();
  });

  it.each([null, 100, 200, 300])(
    "only labels edits recorded after the decision (%s)",
    (externalUpdatedAt) => {
      const { target } = render({
        source: RESOURCE_CITATION_SOURCE,
        decisionUpdatedAt: 200,
        row: { ...connectorRecordOf(RESOURCE_CITATION_ISSUE), externalUpdatedAt },
      });
      expect(target.textContent?.includes("Edited since this decision")).toBe(
        externalUpdatedAt !== null && externalUpdatedAt > 200,
      );
    },
  );
  it("renders Markdown and highlights only the quote without using a changed live description", () => {
    const { target } = render({
      source: {
        ...RESOURCE_CITATION_SOURCE,
        quote: "The `@smoke` project works.",
        excerpt: "Before. The `@smoke` project works. After.",
      },
      row: connectorRecordOf({
        ...RESOURCE_CITATION_ISSUE,
        description: "A newer source says something different.",
      }),
    });
    expect(target.querySelector("code")?.textContent).toBe("@smoke");
    expect(
      Array.from(target.querySelectorAll("mark"))
        .map((mark) => mark.textContent)
        .join(""),
    ).toBe("The @smoke project works.");
    expect(target.textContent).toContain("Before. ");
    expect(target.textContent).toContain(" After.");
    expect(target.textContent).not.toContain("A newer source");
  });
});

describe("resourcePartLabel", () => {
  it("names each part kind for the reader", () => {
    const { part } = RESOURCE_CITATION_SOURCE;

    expect(resourcePartLabel({ ...part, kind: "body" })).toBe("Description");
    expect(resourcePartLabel({ ...part, kind: "comment", author: null })).toBe("Comment");
    expect(resourcePartLabel({ ...part, kind: "summary" })).toBe("Summary");
    expect(resourcePartLabel({ ...part, kind: "transcript" })).toBe("Transcript");
  });
});
