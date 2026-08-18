// @vitest-environment jsdom

import type { AuthContext } from "$lib/components/authGuard/types";
import type { ResolvedComposerSource } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import ComposerPersistenceHarness from "./ComposerPersistenceHarness.test.svelte";

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    postDraft: {
      delete: (args: unknown) => ({ kind: "delete", args }),
      promote: (args: unknown) => ({ kind: "promote", args }),
      save: (args: unknown) => ({ kind: "save", args }),
    },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate: mocks.mutate }),
}));

interface MutationOutcome {
  type: "complete" | "error";
}

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const workingSource = { type: "working" } as const;
const draftSource: ResolvedComposerSource = {
  type: "draft",
  draft: {
    id: "draft-id",
    memberId: "member-id",
    teamId: "circle-id",
    title: doc("Saved title"),
    content: doc("Saved body"),
    updatedAt: Date.now(),
  },
};
const auth = {
  memberId: "member-id",
  orgId: "org-id",
} as AuthContext;
const context = new Map<string, unknown>([[AUTH_CTX_KEY, auth]]);
const mounted: Array<ReturnType<typeof mount>> = [];

const deferMutation = () => {
  const client = Promise.withResolvers<MutationOutcome>();
  const server = Promise.withResolvers<MutationOutcome>();
  mocks.mutate.mockReturnValue({ client: client.promise, server: server.promise });
  return { client, server };
};

const mountHarness = (source: ResolvedComposerSource) => {
  const harness = mount(ComposerPersistenceHarness, {
    context,
    props: { source },
    target: document.body,
  });
  mounted.push(harness);
  flushSync();
  return harness;
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  localStorage.clear();
  vi.useRealTimers();
});

describe("composer persistence", () => {
  it("exposes save-as-draft only for working compositions", () => {
    const working = mountHarness(workingSource);
    const saved = mountHarness(draftSource);

    expect(working.session().saveAsDraft).toBeDefined();
    expect(working.session().saveAsDraft?.discard).toBeDefined();
    expect(saved.session().saveAsDraft).toBeUndefined();
  });

  it("returns explicit close decisions for clean and dirty sessions", () => {
    const working = mountHarness(workingSource);
    const saved = mountHarness(draftSource);

    expect(working.session().requestClose("explicit")).toEqual({ type: "close" });
    expect(saved.session().requestClose("explicit")).toEqual({ type: "close" });

    working.setTitle("Working edit");
    saved.setTitle("Saved edit");
    deferMutation();

    expect(working.session().requestClose("explicit")).toEqual({ type: "confirm" });
    expect(saved.session().requestClose("explicit").type).toBe("saving");
  });

  it("blocks passive close while an upload is unresolved", () => {
    const working = mountHarness(workingSource);
    const saved = mountHarness(draftSource);
    working.addUploadPlaceholder();
    saved.addUploadPlaceholder();

    expect(working.session().requestClose("passive")).toEqual({
      type: "blocked",
      reason: "uploading",
    });
    expect(saved.session().requestClose("passive")).toEqual({
      type: "blocked",
      reason: "uploading",
    });
  });

  it("keeps working content after client or server draft-save failure", async () => {
    const harness = mountHarness(workingSource);
    harness.setTitle("Keep this work");

    const clientFailure = deferMutation();
    const firstSave = harness.session().saveAsDraft?.save();
    clientFailure.client.resolve({ type: "error" });
    clientFailure.server.resolve({ type: "error" });

    expect(await firstSave?.client).toBe(false);
    expect(await firstSave?.server).toBe(false);
    expect(harness.titleText()).toBe("Keep this work");

    const serverFailure = deferMutation();
    const secondSave = harness.session().saveAsDraft?.save();
    serverFailure.client.resolve({ type: "complete" });
    serverFailure.server.resolve({ type: "error" });

    expect(await secondSave?.client).toBe(true);
    expect(await secondSave?.server).toBe(false);
    expect(harness.titleText()).toBe("Keep this work");
  });

  it("restores a published working composition only over its untouched replacement", () => {
    const harness = mountHarness(workingSource);
    harness.setTitle("Submitted work");
    const firstAttempt = harness.session().beginPublish();
    firstAttempt.settleClient("accepted");

    expect(
      firstAttempt.settleServer({
        outcome: "rejected",
        composerOpen: false,
        onOptimisticPath: false,
      }),
    ).toEqual({ type: "working" });

    const secondAttempt = harness.session().beginPublish();
    secondAttempt.settleClient("accepted");
    harness.setTeamId("new-circle");

    expect(
      secondAttempt.settleServer({
        outcome: "rejected",
        composerOpen: false,
        onOptimisticPath: false,
      }),
    ).toBeNull();
  });

  it("returns saved-draft recovery after authoritative publication failure", () => {
    const harness = mountHarness(draftSource);
    const attempt = harness.session().beginPublish();

    expect(
      attempt.settleServer({
        outcome: "rejected",
        composerOpen: false,
        onOptimisticPath: true,
      }),
    ).toEqual({ type: "draft", draftId: "draft-id" });
  });
});
