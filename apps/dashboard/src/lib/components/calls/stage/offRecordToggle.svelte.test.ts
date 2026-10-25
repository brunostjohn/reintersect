import type { CallOffRecord } from "$lib/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OffRecordToggle } from "./offRecordToggle.svelte";

const mocks = vi.hoisted(() => ({ toastError: vi.fn() }));

vi.mock("svelte-sonner", () => ({ toast: { error: mocks.toastError } }));

const deferred = () => {
  const holder: { resolve?: () => void } = {};
  const promise = new Promise<void>((resolve) => {
    holder.resolve = resolve;
  });

  return { promise, resolve: () => holder.resolve?.() };
};

const makeToggle = (offRecord: CallOffRecord | null) => {
  const setOffRecord = vi.fn((_offRecord: boolean) => Promise.resolve());
  const toggle = new OffRecordToggle(
    () => ({ offRecord, setOffRecord }),
    () => "call",
  );

  return { toggle, setOffRecord };
};

afterEach(() => {
  vi.clearAllMocks();
});

describe("OffRecordToggle", () => {
  it("asks once for the opposite state and stays pending until the request settles", async () => {
    const { toggle, setOffRecord } = makeToggle(null);
    const request = deferred();

    setOffRecord.mockReturnValueOnce(request.promise);

    const first = toggle.toggle();

    expect(toggle.pending).toBe(true);

    await toggle.toggle();

    expect(setOffRecord).toHaveBeenCalledTimes(1);
    expect(setOffRecord).toHaveBeenCalledWith(true);

    request.resolve();
    await first;

    expect(toggle.pending).toBe(false);
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("says it couldn't go off the record and clears pending when the request fails", async () => {
    const { toggle, setOffRecord } = makeToggle(null);

    setOffRecord.mockRejectedValueOnce(new Error("refused"));
    await toggle.toggle();

    expect(toggle.pending).toBe(false);
    expect(mocks.toastError).toHaveBeenCalledWith(
      m.calls_stage_off_record_failed({ noun: "call" }),
    );
  });

  it("says it couldn't resume when going back on the record fails", async () => {
    const { toggle, setOffRecord } = makeToggle({ since: 1, byName: "Grace" });

    setOffRecord.mockRejectedValueOnce(new Error("refused"));
    await toggle.toggle();

    expect(setOffRecord).toHaveBeenCalledWith(false);
    expect(mocks.toastError).toHaveBeenCalledWith(m.calls_stage_on_record_failed({ noun: "call" }));
  });
});
