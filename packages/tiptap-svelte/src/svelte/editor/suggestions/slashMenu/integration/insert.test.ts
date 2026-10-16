// @vitest-environment jsdom

import type { IntegrationReferenceDetails } from "@reintersect/effect/schema/externalReferences";
import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
import {
  ExternalReference,
  ExternalReferenceAttrsSchema,
  ReferenceBlock,
} from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { Schema } from "effect";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ExternalReferenceNode from "#svelte/nodes/externalReference/ExternalReferenceNode.svelte";
import {
  INTEGRATION_STORY_APP,
  INTEGRATION_STORY_DEPLOYMENT,
  integrationRecordOf,
  integrationStoryApps,
  integrationStoryData,
} from "#svelte/nodes/externalReference/providers/integration/integrationStoryFixtures.ts";
import { insertWhenReady, integrationReferenceNodes } from "./insert";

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

vi.mock("runed", async (importOriginal) => ({
  ...(await importOriginal<typeof import("runed")>()),
  useResizeObserver: () => undefined,
}));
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

const APP_TITLE = INTEGRATION_STORY_DEPLOYMENT.title;

const ADDRESS = "deploys.example.com/acme/web/dpl_9xk2";

const { provider, appId, kind, externalId, identifier, url } = INTEGRATION_STORY_DEPLOYMENT;

const WITHHELD: IntegrationReferenceDetails = {
  provider,
  appId,
  kind,
  externalId,
  identifier,
  url,
  access: "forbidden",
  title: "deploys.example.com",
  description: null,
};

const editors: Array<Editor> = [];

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  for (const editor of editors.splice(0)) editor.destroy();
  document.body.replaceChildren();
});

const editorWith = (blocks: boolean) => {
  const editor = new Editor({
    extensions: [
      StarterKit,
      ExternalReference().baseNodeCreate(),
      ...(blocks ? [ReferenceBlock().baseNodeCreate()] : []),
    ],
  });
  editors.push(editor);

  return editor;
};

const insertedNodes = (blocks: boolean) =>
  integrationReferenceNodes({
    editor: editorWith(blocks),
    kind: { kind, title: "Deployment", hasBlock: blocks },
    placement: { identifier, url },
  });

const insertedChipAttrs = () =>
  Schema.decodeUnknownSync(ExternalReferenceAttrsSchema)(insertedNodes(false)[0]?.attrs);

interface RenderChipOptions {
  readonly scope: string;
  readonly visibleRow: boolean;
  readonly interactive: boolean;
}

const renderChip = ({ scope, visibleRow, interactive }: RenderChipOptions) => {
  const resolve = vi.fn<ExternalReferenceAdapter["resolve"]>(async () => WITHHELD);
  const adapter: ExternalReferenceAdapter = {
    resolve,
    settingsHref: () => undefined,
    accountSettingsHref: () => undefined,
    scopeKey: () => scope,
  };
  const context = new Map<unknown, unknown>([
    [Symbol.for("@reintersect/tiptap/external-reference-adapter"), adapter],
    [
      Symbol.for("@reintersect/tiptap/reference-data-adapter"),
      integrationStoryData({
        scope,
        rows: visibleRow ? [integrationRecordOf(INTEGRATION_STORY_DEPLOYMENT)] : [],
        settled: true,
      }),
    ],
    [Symbol.for("@reintersect/tiptap/rich-content-interactive"), { current: interactive }],
    [
      Symbol.for("@reintersect/tiptap/integration-app-adapter"),
      integrationStoryApps(INTEGRATION_STORY_APP),
    ],
  ]);

  mounted.push(
    mount(ExternalReferenceNode, { target: document.body, props: insertedChipAttrs(), context }),
  );
  flushSync();

  return { resolve };
};

const chipText = () => document.querySelector("a")?.textContent?.replace(/\s+/gu, " ").trim();

describe("integrationReferenceNodes", () => {
  it.each([false, true])("stores the address, never the app's title (block %s)", (blocks) => {
    expect(insertedNodes(blocks)[0]).toEqual({
      type: blocks ? "referenceBlock" : "externalReference",
      attrs: { provider: "integration", identifier, url, title: ADDRESS },
    });
    expect(JSON.stringify(insertedNodes(blocks))).not.toContain(APP_TITLE);
  });

  it("titles the chip from the row for a member whose access was granted", () => {
    renderChip({ scope: "integration-insert-granted", visibleRow: true, interactive: false });

    expect(chipText()).toBe(APP_TITLE);
  });

  it("shows the plain link to a member the row is hidden from", async () => {
    const { resolve } = renderChip({
      scope: "integration-insert-withheld",
      visibleRow: false,
      interactive: true,
    });

    await vi.waitFor(() => expect(resolve).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(chipText()).toContain("Restricted"));
    expect(chipText()).toContain(ADDRESS);
    expect(document.body.innerHTML).not.toContain(APP_TITLE);
  });
});

const COMMAND = "/deploys";

const editorWithCommand = () => {
  const editor = editorWith(false);

  editor.commands.setContent(`<p>${COMMAND}</p>`);

  return { editor, range: { from: 1, to: 1 + COMMAND.length } };
};

const CHIP = [{ type: "text", text: "Deployment chip" }];

describe("insertWhenReady", () => {
  it("keeps the typed command until the app answers, then replaces it", async () => {
    const { editor, range } = editorWithCommand();
    const answer = Promise.withResolvers<ReadonlyArray<{ type: string; text: string }>>();
    const inserting = insertWhenReady({ editor, range, content: answer.promise });

    expect(editor.getText()).toBe(COMMAND);

    editor.commands.insertContentAt(editor.state.doc.content.size - 1, " and more");
    answer.resolve(CHIP);
    await inserting;

    expect(editor.getText()).toBe("Deployment chip and more");
  });

  it.each([
    ["the app inserts nothing", () => Promise.resolve(undefined)],
    ["the request fails", () => Promise.reject(new Error("offline"))],
  ])("leaves the typed command in place when %s", async (_, content) => {
    const { editor, range } = editorWithCommand();

    await expect(insertWhenReady({ editor, range, content: content() })).resolves.toBeUndefined();
    expect(editor.getText()).toBe(COMMAND);
  });
});
