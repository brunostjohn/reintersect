import { ScrollWriteLedger } from "@reintersect/virtual-svelte";
import { flushSync } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import { ReaderScroll } from "./readerScroll.svelte";

const cleanups: (() => void)[] = [];

const mount = () => {
  const element = document.createElement("div");
  const ledger = new ScrollWriteLedger();
  const holder: { reader?: ReaderScroll } = {};
  cleanups.push(
    $effect.root(() => {
      holder.reader = new ReaderScroll({ getScrollElement: () => element, ledger });
    }),
  );
  flushSync();
  if (!holder.reader) throw new Error("Missing reader scroll observer");

  return { reader: holder.reader, element, ledger };
};

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.useRealTimers();
});

test("only reader movement after a gesture publishes a return signal", () => {
  const { reader, element, ledger } = mount();
  ledger.classify(100);
  expect(reader.position).toBeNull();

  element.dispatchEvent(new WheelEvent("wheel", { deltaY: 100 }));
  ledger.record(150);
  ledger.classify(150);
  expect(reader.position).toBeNull();

  ledger.classify(200);
  expect(reader.position).toEqual({ from: 150, to: 200 });
  const movement = reader.position;
  ledger.classify(200);
  expect(reader.position).toBe(movement);
});

test("a layout shift after the gesture window cannot resume following", () => {
  vi.useFakeTimers();
  const { reader, element, ledger } = mount();
  element.dispatchEvent(new WheelEvent("wheel", { deltaY: 100 }));
  ledger.classify(100);
  const movement = reader.position;
  vi.advanceTimersByTime(1000);
  ledger.classify(200);
  expect(reader.position).toBe(movement);
});

test("scrolling inside the composer does not arm thread return", () => {
  const { reader, element, ledger } = mount();
  const editor = document.createElement("div");
  editor.setAttribute("contenteditable", "true");
  element.append(editor);
  editor.dispatchEvent(new WheelEvent("wheel", { deltaY: 100, bubbles: true }));
  ledger.classify(100);
  expect(reader.position).toBeNull();
});
