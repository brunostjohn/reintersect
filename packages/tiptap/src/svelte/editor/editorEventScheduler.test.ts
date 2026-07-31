import { describe, expect, it, vi } from "vitest";
import { createEditorEventScheduler } from "./editorEventScheduler";

describe("createEditorEventScheduler", () => {
  it("coalesces editor events within the same turn", async () => {
    const update = vi.fn();
    const scheduler = createEditorEventScheduler(update);

    scheduler.schedule();
    scheduler.schedule();
    scheduler.schedule();

    expect(update).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(update).toHaveBeenCalledOnce();
  });

  it("makes queued and future work inert after disposal", async () => {
    const update = vi.fn();
    const scheduler = createEditorEventScheduler(update);

    scheduler.schedule();
    scheduler.dispose();
    await Promise.resolve();
    scheduler.schedule();
    await Promise.resolve();

    expect(update).not.toHaveBeenCalled();
  });

  it("can schedule another update after the previous microtask", async () => {
    const update = vi.fn();
    const scheduler = createEditorEventScheduler(update);

    scheduler.schedule();
    await Promise.resolve();
    scheduler.schedule();
    await Promise.resolve();

    expect(update).toHaveBeenCalledTimes(2);
  });
});
