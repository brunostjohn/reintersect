// @vitest-environment jsdom

import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { ReferenceDataAdapter } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import {
  connectorRecordOf,
  referenceDataContext,
  WEB_DETAILS_HERO,
} from "./connectorRecordFixtures";
import ReferenceGlyph from "./ReferenceGlyph.svelte";
import StaticExternalReference from "./StaticExternalReference.svelte";
import { LINEAR_STORY_ISSUE } from "./storyFixtures";

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { referenceUiStub } = await import(
      "#svelte/nodes/externalReference/__test__/referenceUiStub.ts"
    );

    return referenceUiStub(() => false);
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

const LINEAR_ATTRS: ExternalReferenceAttrs = {
  provider: "linear",
  identifier: LINEAR_STORY_ISSUE.identifier,
  url: LINEAR_STORY_ISSUE.url,
  title: "Stored title",
};

const WEB_ATTRS: ExternalReferenceAttrs = {
  provider: "web",
  identifier: WEB_DETAILS_HERO.identifier,
  url: WEB_DETAILS_HERO.url ?? "",
  title: null,
};

const staticAdapter = (overrides: Partial<ReferenceDataAdapter> = {}): ReferenceDataAdapter => ({
  scope: "workspace-1",
  useConnectorResource: () => settledQuery(),
  imageUrls: {
    linkImage: ({ imageKey, width }) => `https://images.test/${imageKey}?w=${width}`,
    favicon: ({ iconKey, size }) => `https://icons.test/${iconKey}?w=${size}`,
  },
  ...overrides,
});

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

const renderChip = (context?: Map<unknown, unknown>) => {
  mounted.push(
    mount(StaticExternalReference, { target: document.body, props: LINEAR_ATTRS, context }),
  );
  flushSync();

  return document.querySelector("a");
};

const renderGlyph = (context?: Map<unknown, unknown>) => {
  mounted.push(
    mount(ReferenceGlyph, {
      target: document.body,
      props: { attrs: WEB_ATTRS, details: WEB_DETAILS_HERO },
      context,
    }),
  );
  flushSync();

  return document.querySelector("img");
};

describe("reference data adapter", () => {
  it("titles a chip from a static adapter's connector record without any Zero provider", () => {
    const record = connectorRecordOf(LINEAR_STORY_ISSUE);
    const chip = renderChip(
      referenceDataContext(staticAdapter({ useConnectorResource: () => settledQuery(record) })),
    );

    expect(chip?.textContent).toContain(LINEAR_STORY_ISSUE.title);
    expect(chip?.getAttribute("href")).toBe(LINEAR_ATTRS.url);
  });

  it("renders the chip from its own attrs when no adapter is provided", () => {
    const chip = renderChip();

    expect(chip?.textContent).toContain("Stored title");
  });

  it("builds web favicons through the adapter's image URL resolver", () => {
    const image = renderGlyph(referenceDataContext(staticAdapter()));

    expect(image?.getAttribute("src")).toBe("https://icons.test/links/favicons/example.com?w=32");
    expect(image?.getAttribute("srcset")).toBe(
      "https://icons.test/links/favicons/example.com?w=32 1x, https://icons.test/links/favicons/example.com?w=64 2x",
    );
  });

  it("never requests a session-only image without a resolver", () => {
    expect(renderGlyph()).toBeNull();
    expect(document.querySelector("svg")).not.toBeNull();
  });
});
