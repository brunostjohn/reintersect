// @vitest-environment jsdom

import type { useZero } from "$lib/components/zero";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PostDraftAutosaveHarness from "./PostDraftAutosaveHarness.test.svelte";

const mocks = vi.hoisted(() => ({
  useZero: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    postDraft: {
      save: (args: unknown) => ({ kind: "save", args }),
      delete: (args: unknown) => ({ kind: "delete", args }),
    },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZero: mocks.useZero,
}));

interface RecordedMutation {
  descriptor: { kind: "save" | "delete"; args: Record<string, unknown> };
  resolveClient: (outcome: { type: string }) => void;
  resolveServer: (outcome: { type: string }) => void;
}

const createFakeZero = ({ deferClient = false } = {}) => {
  const mutations: RecordedMutation[] = [];
  const zero = {
    mutate: (descriptor: RecordedMutation["descriptor"]) => {
      const clientResult = Promise.withResolvers<{ type: string }>();
      const serverResult = Promise.withResolvers<{ type: string }>();
      const client = deferClient ? clientResult.promise : Promise.resolve({ type: "complete" });
      mutations.push({
        descriptor,
        resolveClient: clientResult.resolve,
        resolveServer: serverResult.resolve,
      });
      return { client, server: serverResult.promise };
    },
  } as unknown as ReturnType<typeof useZero>;

  return { mutations, zero };
};

const mounted: Array<ReturnType<typeof mount>> = [];

const mountHarness = (zero: ReturnType<typeof useZero>, draftId = "draft-under-test") => {
  mocks.useZero.mockReturnValue(zero);
  const component = mount(PostDraftAutosaveHarness, {
    props: { draftId },
    target: document.body,
  });
  mounted.push(component);
  flushSync();
  return { component };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
});

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("usePostDraftAutosave", () => {
  it("saves one latest complete snapshot 750ms after the last change", async () => {
    const { mutations, zero } = createFakeZero();
    const { component: harness } = mountHarness(zero);

    harness.setTitle("first");
    harness.setTitle("second");
    await vi.advanceTimersByTimeAsync(749);
    expect(mutations).toHaveLength(0);

    harness.setContent("latest body");
    harness.setTeamId("circle-1");
    flushSync();
    await vi.advanceTimersByTimeAsync(750);

    expect(mutations).toHaveLength(1);
    expect(mutations[0]?.descriptor.kind).toBe("save");
    expect(mutations[0]?.descriptor.args.id).toBe("draft-under-test");
    expect(mutations[0]?.descriptor.args.teamId).toBe("circle-1");
    expect(JSON.stringify(mutations[0]?.descriptor.args.title)).toContain("second");
    expect(JSON.stringify(mutations[0]?.descriptor.args.content)).toContain("latest body");
    expect(harness.session().status).toBe("saving");

    mutations[0]?.resolveServer({ type: "complete" });
    await vi.advanceTimersByTimeAsync(0);
    expect(harness.session().status).toBe("saved");
  });

  it("keeps a failed save dirty and retries the current snapshot", async () => {
    const { mutations, zero } = createFakeZero();
    const { component: harness } = mountHarness(zero);

    harness.setTitle("will fail");
    await vi.advanceTimersByTimeAsync(750);
    mutations[0]?.resolveServer({ type: "error" });
    await vi.advanceTimersByTimeAsync(0);

    expect(harness.session().status).toBe("error");

    harness.setTitle("retried snapshot");
    await vi.advanceTimersByTimeAsync(750);

    expect(mutations).toHaveLength(2);
    expect(JSON.stringify(mutations[1]?.descriptor.args.title)).toContain("retried snapshot");
  });

  it("skips timed autosave while empty and deletes on close instead", async () => {
    const { mutations, zero } = createFakeZero();
    const { component: harness } = mountHarness(zero);

    harness.setTitle("meaningful");
    harness.setTitle("");
    await vi.advanceTimersByTimeAsync(1500);
    expect(mutations).toHaveLength(0);

    const mutation = harness.session().finishForClose();
    await vi.advanceTimersByTimeAsync(0);
    expect(mutations).toHaveLength(1);
    expect(mutations[0]?.descriptor.kind).toBe("delete");
    expect(mutations[0]?.descriptor.args).toEqual({ id: "draft-under-test" });

    expect(await mutation.client).toBe(true);
    mutations[0]?.resolveServer({ type: "complete" });
    expect(await mutation.server).toBe(true);
  });

  it("waits for client acceptance without waiting for server settlement", async () => {
    const { mutations, zero } = createFakeZero({ deferClient: true });
    const { component: harness } = mountHarness(zero);

    harness.setTitle("final text");
    const mutation = harness.session().finishForClose();
    const onClose = vi.fn();
    void mutation.client.then(onClose);
    await vi.advanceTimersByTimeAsync(0);

    expect(mutations).toHaveLength(1);
    expect(JSON.stringify(mutations[0]?.descriptor.args.title)).toContain("final text");
    expect(onClose).not.toHaveBeenCalled();

    mutations[0]?.resolveClient({ type: "complete" });
    expect(await mutation.client).toBe(true);
    expect(onClose).toHaveBeenCalledOnce();

    mutations[0]?.resolveServer({ type: "complete" });
    expect(await mutation.server).toBe(true);
  });

  it("saves the current snapshot when close requests a flush", async () => {
    const { mutations, zero } = createFakeZero();
    const { component: harness } = mountHarness(zero);

    harness.setTitle("settled");
    await vi.advanceTimersByTimeAsync(750);
    mutations[0]?.resolveServer({ type: "complete" });
    await vi.advanceTimersByTimeAsync(0);

    expect(await harness.session().finishForClose().client).toBe(true);
    expect(mutations).toHaveLength(2);
  });

  it("invalidates pending work when publishing consumes the draft", async () => {
    const { mutations, zero } = createFakeZero();
    const { component: harness } = mountHarness(zero);

    harness.setTitle("about to publish");
    await vi.advanceTimersByTimeAsync(100);

    harness.session().enterPublishTerminal();
    await vi.advanceTimersByTimeAsync(2000);

    expect(mutations).toHaveLength(0);

    harness.setTitle("late edit");
    await vi.advanceTimersByTimeAsync(2000);
    expect(mutations).toHaveLength(0);
  });

  it("resumes autosave when optimistic publication fails", async () => {
    const { mutations, zero } = createFakeZero();
    const { component: harness } = mountHarness(zero);

    harness.setTitle("still a draft");
    await vi.advanceTimersByTimeAsync(100);
    harness.session().enterPublishTerminal();

    harness.session().resumeAfterFailedPublish();
    await vi.advanceTimersByTimeAsync(750);

    expect(mutations).toHaveLength(1);
    expect(mutations[0]?.descriptor.kind).toBe("save");
    expect(JSON.stringify(mutations[0]?.descriptor.args.title)).toContain("still a draft");
  });

  it("returns the background server failure after client acceptance", async () => {
    const { mutations, zero } = createFakeZero();
    const { component: harness } = mountHarness(zero);

    harness.setTitle("latest text");
    const mutation = harness.session().finishForClose();
    await vi.advanceTimersByTimeAsync(0);

    expect(await mutation.client).toBe(true);

    mutations[0]?.resolveServer({ type: "error" });
    await vi.advanceTimersByTimeAsync(0);

    expect(await mutation.server).toBe(false);
  });
});
