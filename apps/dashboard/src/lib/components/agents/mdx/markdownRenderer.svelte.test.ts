import type { MarkdownParseRequest } from "./types";
import {
  MARKDOWN_BLOCK_BATCH_SIZE,
  MARKDOWN_SYNC_LIMIT,
  MarkdownParser,
} from "@reintersect/agent-markdown-svelte/parser";
import { cleanup, render } from "@testing-library/svelte";
import { Array as EffectArray } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Harness from "./AgentMdxHarness.test.svelte";
import { MarkdownRenderer } from "./markdownRenderer.svelte";

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));

class TestMarkdownWorker extends EventTarget {
  static readonly instances: TestMarkdownWorker[] = [];
  readonly parser = new MarkdownParser();
  readonly requests: string[] = [];
  readonly terminate = vi.fn();

  constructor() {
    super();
    TestMarkdownWorker.instances.push(this);
  }

  override addEventListener(
    type: string,
    callback: EventListenerOrEventListenerObject | null,
    options?: AddEventListenerOptions | boolean,
  ) {
    super.addEventListener(type, callback, options);

    if (type === "message")
      queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data: [0] })));
  }

  postMessage(
    message:
      | readonly [0, readonly [number, 0, MarkdownParseRequest]]
      | readonly [0, readonly [number, 1]]
      | readonly [1],
  ) {
    if (message[0] === 1 || message[1][1] === 1) return;

    const [id, , request] = message[1];
    const patch = this.parser.parse(request.content);

    if (!request.prime) this.requests.push(request.content);

    const patches =
      request.prime || patch.changes.length === 0
        ? [{ length: patch.length, changes: [] }]
        : EffectArray.chunksOf(patch.changes, MARKDOWN_BLOCK_BATCH_SIZE).map((changes) => ({
            length: patch.length,
            changes,
          }));

    for (const value of patches) {
      this.dispatchEvent(
        new MessageEvent("message", { data: [1, [id, 0, [structuredClone(value)]]] }),
      );
    }

    this.dispatchEvent(new MessageEvent("message", { data: [1, [id, 1]] }));
  }
}

const frames = new Map<number, FrameRequestCallback>();
const renderers: MarkdownRenderer[] = [];
const flushFrame = () => {
  const entry = frames.entries().next().value;

  if (!entry) throw new Error("No pending Markdown publication frame");

  frames.delete(entry[0]);
  entry[1](0);
};

beforeEach(() => {
  frames.clear();
  TestMarkdownWorker.instances.splice(0);
  vi.stubGlobal("Worker", TestMarkdownWorker);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = Math.max(0, ...frames.keys()) + 1;

    frames.set(id, callback);

    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
});

afterEach(async () => {
  cleanup();

  for (const renderer of renderers.splice(0)) renderer.dispose();

  await vi.waitFor(() => {
    expect(
      TestMarkdownWorker.instances.every((worker) => worker.terminate.mock.calls.length > 0),
    ).toBe(true);
  });

  vi.unstubAllGlobals();
});

describe("MarkdownRenderer worker lifecycle", () => {
  it("coalesces queued revisions and publishes changed blocks in bounded frames", async () => {
    const prefix = "# Stable heading\n\nStable paragraph.\n\n";
    const renderer = new MarkdownRenderer(prefix);

    renderers.push(renderer);
    const [stable] = renderer.blocks;
    const first =
      prefix +
      Array.from(
        { length: 30 },
        (_, index) => `Paragraph ${index}: ${"text ".repeat(300)}\n\n`,
      ).join("");

    renderer.update(first);

    await vi.waitFor(() => expect(frames.size).toBe(1));

    const [worker] = TestMarkdownWorker.instances;

    expect(worker?.requests).toEqual([first]);
    expect(renderer.blocks).toHaveLength(2);

    for (const suffix of ["Older", "Intermediate", "Latest"]) renderer.update(`${first}${suffix}`);

    await vi.waitFor(() => expect(worker?.requests.at(-1)).toBe(`${first}Latest`));

    expect(worker?.requests).not.toContain(`${first}Intermediate`);
    expect(worker?.requests.length).toBeLessThanOrEqual(3);

    flushFrame();

    await vi.waitFor(() => expect(renderer.blocks).toHaveLength(10));

    expect(renderer.blocks.length).toBeLessThanOrEqual(2 + MARKDOWN_BLOCK_BATCH_SIZE);
    expect(renderer.blocks[0]).toBe(stable);

    for (const _ of [0, 1, 2]) {
      await vi.waitFor(() => expect(frames.size).toBe(1));
      flushFrame();
    }

    await vi.waitFor(() => expect(renderer.blocks).toHaveLength(33));
    expect(renderer.blocks[0]).toBe(stable);
    expect(JSON.stringify(renderer.blocks)).toContain("Latest");
    expect(JSON.stringify(renderer.blocks)).not.toContain("Intermediate");

    renderer.dispose();
  });

  it("terminates an active worker, discards queued snapshots, and cancels pending publication", async () => {
    const renderer = new MarkdownRenderer("");

    renderers.push(renderer);
    const content = "unfinished content ".repeat(MARKDOWN_SYNC_LIMIT);

    renderer.update(content);

    await vi.waitFor(() => expect(frames.size).toBe(1));

    renderer.update(`${content} queued`);
    renderer.dispose();

    await vi.waitFor(() => expect(frames.size).toBe(0));

    expect(renderer.blocks).toEqual([]);
    const requestCount = TestMarkdownWorker.instances[0]?.requests.length;

    renderer.update(`${content} after disposal`);

    expect(TestMarkdownWorker.instances[0]?.requests.length).toBe(requestCount);
    expect(TestMarkdownWorker.instances[0]?.terminate).toHaveBeenCalledOnce();
  });

  it("keeps native disclosure state while crossing the worker threshold", async () => {
    const prefix = '<Details title="Preserve disclosure">\n\nVisible detail.\n\n</Details>\n\n';
    const view = render(Harness, { content: prefix });
    const details = view.container.querySelector("details");

    expect(details).not.toBeNull();

    if (!details) return;

    details.open = true;

    await view.rerender({ content: `${prefix}${"Reasoning text ".repeat(3000)}` });
    await vi.waitFor(() => expect(frames.size).toBe(1));
    flushFrame();

    await vi.waitFor(() => expect(view.container.textContent).toContain("Reasoning text"));

    expect(view.container.querySelector("details")).toBe(details);
    expect(details.open).toBe(true);
  });

  it("renders full escaped source when a browser worker is unavailable", () => {
    vi.stubGlobal("Worker", undefined);

    const content = `<script>alert(1)</script>${"full source ".repeat(4000)}`;
    const view = render(Harness, { content });

    expect(view.container.textContent).toBe(content);
    expect(view.container.querySelector("script")).toBeNull();
    expect(TestMarkdownWorker.instances).toHaveLength(0);
  });

  it("falls back to the latest full source and reports worker construction failure", async () => {
    const { captureException } = await import("@sentry/sveltekit");

    vi.stubGlobal(
      "Worker",
      class UnavailableWorker {
        constructor() {
          throw new Error("Worker unavailable");
        }
      },
    );

    const content = "Full preserved source ".repeat(2000);
    const view = render(Harness, { content });

    await vi.waitFor(() => expect(view.container.textContent).toBe(content));

    expect(view.container.textContent).toBe(content);
    expect(captureException).toHaveBeenCalledWith(
      new Error("Agent Markdown formatting worker failed"),
    );
  });
});
