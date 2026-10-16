// @vitest-environment jsdom

import type {
  IntegrationInsertTarget,
  IntegrationReferenceRequest,
  IntegrationSlashAdapter,
} from "./types.ts";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { flushSync, mount, tick, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Harness from "./IntegrationSearchHarness.test.svelte";

vi.mock("@reintersect/ui", () => ({
  COMPACT_MENU_CONTENT_CLASS: "compact-menu",
  buttonVariants: () => "button",
  cn: (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(" "),
  syncShimmerPhase: () => undefined,
}));

const RESULT = { url: "https://deploy.acme.dev/web/4211", title: "web rollout 4211" };

const mounted: Array<ReturnType<typeof mount>> = [];
const editors: Array<Editor> = [];

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  for (const editor of editors.splice(0)) editor.destroy();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const pickWith = async (target: IntegrationInsertTarget | undefined) => {
  const requests: Array<IntegrationReferenceRequest> = [];
  const adapter: IntegrationSlashAdapter = {
    apps: [
      {
        appId: "app_acme",
        installId: "install_acme",
        slug: "acme",
        name: "Acme Deploys",
        dev: false,
        blocks: [],
        kinds: [{ kind: "deployment", title: "Deployments", hasBlock: false }],
      },
    ],
    insertBlock: () => Promise.resolve(undefined),
    searchQueryOptions: ({ query }) => ({
      queryKey: ["integration-search-test", query],
      queryFn: () => Promise.resolve([RESULT]),
    }),
    resolveReference: (request) => {
      requests.push(request);

      return Promise.resolve(undefined);
    },
  };
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [StarterKit],
    content: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "/acme web" }] }],
    },
  });

  editors.push(editor);
  mounted.push(
    mount(Harness, { target: document.body, props: { editor, adapter, query: "web", target } }),
  );
  flushSync();
  await vi.waitFor(() => {
    expect(document.querySelector('[role="menuitem"]')).not.toBeNull();
  });
  document.querySelector<HTMLElement>('[role="menuitem"]')?.click();
  await tick();

  return requests;
};

describe("IntegrationSearch picks", () => {
  it("send the composer's circle with the pick", async () => {
    const target = { kind: "circle", circleId: "circle_1", conversationId: "post_1" } as const;

    const requests = await pickWith(target);

    expect(requests).toMatchObject([{ result: RESULT, target }]);
  });

  it("send no target from a composer without one", async () => {
    const requests = await pickWith(undefined);

    expect(requests).toHaveLength(1);
    expect(requests[0]?.target).toBeUndefined();
  });
});
