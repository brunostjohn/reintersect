import type { JSONContent } from "@tiptap/core";
import { getBaseExtensions, quoteNode } from "@reintersect/tiptap/isomorphic";
import { settledQuery } from "@reintersect/tiptap-svelte/adapters";
import { REPLY_IMAGE_COLUMN } from "@reintersect/tiptap-svelte/imageColumns";
import { generateJSON } from "@tiptap/core";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ViewerChatMessage from "./ViewerChatMessage.svelte";
import ViewerContent from "./ViewerContent.svelte";
import { chatMessageView } from "./viewerChat";
import { OPENING_MESSAGE } from "./viewerChatStoryFixtures";

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

const TEXT = "Ship the update on Friday";
const SOURCE = { kind: "reply", id: OPENING_MESSAGE.messageId } as const;
const CONTENT: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: TEXT, marks: [{ type: "bold" }] }],
    },
  ],
};

const mounted = new Set<ReturnType<typeof mount>>();

const renderMessage = (content: JSONContent = CONTENT) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.add(
    mount(ViewerChatMessage, {
      target,
      props: {
        grouped: true,
        message: {
          ...chatMessageView(OPENING_MESSAGE),
          content,
          cards: [],
          fileIds: [],
          reactions: [],
        },
      },
      context: new Map([
        [
          Symbol.for("@reintersect/tiptap/citation-data-adapter"),
          { useCitationSource: () => settledQuery(undefined) },
        ],
      ]),
    }),
  );
  flushSync();

  const body = target.querySelector<HTMLElement>("[data-testid='connect-viewer-content']");
  if (!body) throw new Error("Chat body did not render");

  return body;
};

afterEach(async () => {
  await Promise.all([...mounted].map((component) => unmount(component)));
  mounted.clear();
  document.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
});

const copyBody = (body: HTMLElement) => {
  const range = document.createRange();
  range.selectNodeContents(body.querySelector("p") ?? body);
  document.getSelection()?.addRange(range);

  const clipboard = new Map<string, string>();
  const event = new Event("copy", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: { setData: (type: string, value: string) => clipboard.set(type, value) },
  });
  body.dispatchEvent(event);

  expect(event.defaultPrevented).toBe(true);

  return {
    text: clipboard.get("text/plain"),
    content: generateJSON(
      clipboard.get("text/html") ?? "",
      getBaseExtensions({ type: "comments" }),
    ),
  };
};

describe("Connect viewer quote copying", () => {
  it("copies a read-only chat selection as an attributed rich quote without engagement", () => {
    const body = renderMessage();
    const copied = copyBody(body);

    expect(copied.text).toBe(TEXT);
    expect(copied.content).toMatchObject({
      type: "doc",
      content: [
        {
          type: "quote",
          attrs: { source: SOURCE, anchor: { exact: TEXT, start: 0 } },
          content: CONTENT.content,
        },
      ],
    });
  });

  it.each([
    ["posts", "post"],
    ["comments", "reply"],
  ] as const)("attributes external %s bodies to the persisted %s source", (type, kind) => {
    const target = document.createElement("div");
    document.body.append(target);
    mounted.add(
      mount(ViewerContent, {
        target,
        props: {
          itemId: `external-${kind}`,
          content: CONTENT,
          fileIds: [],
          memoKey: `external-${kind}`,
          type,
          imageColumn: REPLY_IMAGE_COLUMN,
        },
      }),
    );
    flushSync();

    const body = target.querySelector<HTMLElement>("[data-testid='connect-viewer-content']");
    if (!body) throw new Error("Viewer body did not render");

    expect(copyBody(body).content).toMatchObject({
      content: [{ type: "quote", attrs: { source: { kind, id: `external-${kind}` } } }],
    });
  });

  it("keeps the embedded quote text visible when its source cannot be read", () => {
    const body = renderMessage({
      type: "doc",
      content: [
        quoteNode({
          source: { kind: "reply", id: "protected-source" },
          anchor: { exact: TEXT, prefix: "", suffix: "", start: 0 },
          content: CONTENT.content ?? [],
        }),
      ],
    });

    expect(body.querySelector(".rei-quote-body")?.textContent).toBe(TEXT);
    expect(body.querySelector(".rei-quote-author")).toBeNull();
    expect(body.querySelector(".rei-quote-source")?.getAttribute("href")).toBeNull();
  });
});
