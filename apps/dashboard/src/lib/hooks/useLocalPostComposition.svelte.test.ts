import type { AuthContext } from "$lib/components/authGuard/types";
import type { LocalPostComposition } from "./useLocalPostComposition.svelte";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import LocalPostCompositionHarness from "./LocalPostCompositionHarness.test.svelte";

const AGGREGATE_KEY = "drafts::org1::member1::composer::post";
const LEGACY_TITLE_KEY = "drafts::org1::member1::composer::title";
const LEGACY_CONTENT_KEY = "drafts::org1::member1::composer::content";
const LEGACY_TEAM_KEY = "drafts::org1::member1::composer::selectedCircleId";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const createAuthStub = (initialOrgId = "org1") => {
  const identity = $state({ orgId: initialOrgId });
  const context = {
    get orgId() {
      return identity.orgId;
    },
    get memberId() {
      return "member1";
    },
  } as AuthContext;
  return {
    context: new Map<string, unknown>([[AUTH_CTX_KEY, context]]),
    switchOrg: (nextOrgId: string) => {
      identity.orgId = nextOrgId;
    },
  };
};

const mounted: Array<ReturnType<typeof mount>> = [];

const mountHarness = (auth = createAuthStub()) => {
  const component = mount(LocalPostCompositionHarness, {
    context: auth.context,
    target: document.body,
  });
  mounted.push(component);
  flushSync();
  return component;
};

const storedComposition = (key = AGGREGATE_KEY): LocalPostComposition | undefined => {
  const raw = localStorage.getItem(key);
  return raw === null ? undefined : (JSON.parse(raw) as LocalPostComposition);
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  localStorage.clear();
});

describe("useLocalPostComposition", () => {
  it("migrates the shipped per-field keys once into the aggregate", () => {
    localStorage.setItem(LEGACY_TITLE_KEY, JSON.stringify(doc("legacy title")));
    localStorage.setItem(LEGACY_CONTENT_KEY, JSON.stringify(doc("legacy content")));
    localStorage.setItem(LEGACY_TEAM_KEY, JSON.stringify("team1"));

    const component = mountHarness();

    expect(component.titleText()).toBe("legacy title");
    expect(component.contentText()).toBe("legacy content");
    expect(component.teamId()).toBe("team1");
    expect(localStorage.getItem(LEGACY_TITLE_KEY)).toBeNull();
    expect(localStorage.getItem(LEGACY_CONTENT_KEY)).toBeNull();
    expect(localStorage.getItem(LEGACY_TEAM_KEY)).toBeNull();
    expect(storedComposition()?.teamId).toBe("team1");
    expect(storedComposition()?.updatedAt).toBeTypeOf("number");
  });

  it("migrates a partial legacy composition", () => {
    localStorage.setItem(LEGACY_TEAM_KEY, JSON.stringify("team-only"));

    const component = mountHarness();

    expect(component.titleText()).toBe("");
    expect(component.contentText()).toBe("");
    expect(component.teamId()).toBe("team-only");
    expect(localStorage.getItem(LEGACY_TEAM_KEY)).toBeNull();
  });

  it("never migrates over an existing aggregate", () => {
    localStorage.setItem(
      AGGREGATE_KEY,
      JSON.stringify({
        id: "existing",
        title: doc("aggregate title"),
        content: null,
        teamId: null,
        updatedAt: Date.now(),
      }),
    );
    localStorage.setItem(LEGACY_TITLE_KEY, JSON.stringify(doc("stale legacy")));

    const component = mountHarness();

    expect(component.titleText()).toBe("aggregate title");
    expect(component.compositionId()).toBe("existing");
    expect(localStorage.getItem(LEGACY_TITLE_KEY)).not.toBeNull();
  });

  it("persists circle changes immediately and debounced edits under a stable id", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const before = Date.now();
      const component = mountHarness();
      const id = component.compositionId();

      component.setTeamId("team9");
      expect(storedComposition()?.teamId).toBe("team9");

      component.insertTitle("a title");
      component.insertContent("a body");
      expect(storedComposition()?.title).toBeNull();

      vi.advanceTimersByTime(500);

      const stored = storedComposition();
      expect(stored?.id).toBe(id);
      expect(component.compositionId()).toBe(id);
      expect(stored?.title).toEqual(doc("a title"));
      expect(stored?.content).toEqual(doc("a body"));
      expect(stored?.updatedAt).toBeGreaterThanOrEqual(before);
      expect(component.titleText()).toBe("a title");
      expect(component.contentText()).toBe("a body");
    } finally {
      vi.useRealTimers();
    }
  });

  it("restores the aggregate after a reload", async () => {
    const first = mountHarness();
    first.insertTitle("survives");
    first.setTeamId("team2");
    const id = first.compositionId();
    await unmount(first);
    mounted.splice(mounted.indexOf(first), 1);

    const second = mountHarness();

    expect(second.titleText()).toBe("survives");
    expect(second.teamId()).toBe("team2");
    expect(second.compositionId()).toBe(id);
  });

  it("reset clears the editors, rotates the id, and retains the circle preference", () => {
    const component = mountHarness();
    component.insertTitle("going");
    component.insertContent("away");
    component.setTeamId("team3");
    const previousId = component.compositionId();

    component.reset();

    expect(component.titleText()).toBe("");
    expect(component.contentText()).toBe("");
    expect(component.teamId()).toBe("team3");
    expect(component.compositionId()).not.toBe(previousId);
    expect(storedComposition()?.title).toBeNull();
    expect(storedComposition()?.teamId).toBe("team3");
  });

  it("clears a confirmed save point only when the local composition is unchanged", () => {
    const component = mountHarness();
    component.insertTitle("saved title");
    component.insertContent("saved body");
    const savePoint = component.captureSavePoint();

    component.resetIfUnchanged(savePoint);

    expect(component.titleText()).toBe("");
    expect(component.contentText()).toBe("");
    expect(component.compositionId()).not.toBe(savePoint.id);
  });

  it("returns a detached save point safe for mutation transport", () => {
    const component = mountHarness();
    component.insertTitle("saved title");
    component.insertContent("saved body");

    const savePoint = component.captureSavePoint();

    expect(() => structuredClone(savePoint)).not.toThrow();
  });

  it("clears persisted composition after its editors are destroyed", async () => {
    const component = mountHarness();
    component.insertTitle("published title");
    component.insertContent("published body");
    const savePoint = component.captureSavePoint();

    await unmount(component);
    mounted.splice(mounted.indexOf(component), 1);
    component.discardIfUnchanged(savePoint);

    expect(storedComposition()?.title).toBeNull();
    expect(storedComposition()?.content).toBeNull();
    expect(storedComposition()?.id).not.toBe(savePoint.id);
  });

  it("retains edits made after a save point was captured", () => {
    const component = mountHarness();
    component.insertTitle("saved title");
    const savePoint = component.captureSavePoint();

    component.setTeamId("new-circle");
    component.discardIfUnchanged(savePoint);

    expect(component.titleText()).toBe("saved title");
    expect(component.compositionId()).toBe(savePoint.id);
    expect(component.teamId()).toBe("new-circle");
  });

  it("restores a submitted composition while its replacement remains untouched", async () => {
    const first = mountHarness();
    first.insertTitle("submitted title");
    first.insertContent("submitted body");
    const submitted = first.captureSavePoint();
    const replacement = first.rotate();

    await unmount(first);
    mounted.splice(mounted.indexOf(first), 1);
    expect(first.restoreIfUnchanged(replacement, submitted)).toBe(true);

    const restored = mountHarness();
    expect(restored.titleText()).toBe("submitted title");
    expect(restored.contentText()).toBe("submitted body");
  });

  it("does not restore a submission over newer composer work", async () => {
    const submittedComposer = mountHarness();
    submittedComposer.insertTitle("submitted title");
    const submitted = submittedComposer.captureSavePoint();
    const replacement = submittedComposer.rotate();

    await unmount(submittedComposer);
    mounted.splice(mounted.indexOf(submittedComposer), 1);

    const nextComposer = mountHarness();
    nextComposer.insertTitle("new work");

    expect(nextComposer.restoreIfUnchanged(replacement, submitted)).toBe(false);
    expect(nextComposer.titleText()).toBe("new work");
  });

  it("keeps compositions independent across identity scopes", async () => {
    const auth = createAuthStub();
    const component = mountHarness(auth);
    component.insertTitle("org1 work");
    component.setTeamId("team1");

    flushSync(() => auth.switchOrg("org2"));
    await Promise.resolve();
    flushSync();
    expect(component.titleText()).toBe("");

    component.insertTitle("org2 work");
    flushSync(() => auth.switchOrg("org1"));
    await Promise.resolve();
    flushSync();

    expect(component.titleText()).toBe("org1 work");
    expect(storedComposition("drafts::org2::member1::composer::post")?.title).toEqual(
      doc("org2 work"),
    );
  });
});
