import type { AuthContext } from "$lib/components/authGuard/types";
import type { LocalEditorDraftScope } from "./useLocalEditorDraft.svelte";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import LocalEditorDraftHarness from "./LocalEditorDraftHarness.test.svelte";
import {
  scheduleStaleLocalEditorDraftSweep,
  stashLocalEditorDraft,
  sweepStaleLocalEditorDrafts,
} from "./useLocalEditorDraft.svelte";

interface DraftTargetArgs {
  scope: string;
  targetId: string;
}

interface FakeRemoteRow {
  targetId: string;
  content: unknown;
  targetReplyId: string | null;
  internal: boolean | null;
  updatedAt: number;
}

interface RecordedMutation {
  mutatorName: string;
  args: Record<string, unknown> & DraftTargetArgs;
}

const remote = $state<{
  complete: boolean;
  optimistic: boolean;
  serverOutcome: "success" | "error";
  rows: Record<string, FakeRemoteRow | undefined>;
}>({ complete: false, optimistic: true, serverOutcome: "success", rows: {} });
const mutations: RecordedMutation[] = [];

const rowKey = ({ scope, targetId }: DraftTargetArgs) => `${scope}:${targetId}`;

const applyOptimistically = ({ mutatorName, args }: RecordedMutation) => {
  if (mutatorName === "editorDraft.clear") {
    remote.rows[rowKey(args)] = undefined;
    return;
  }

  remote.rows[rowKey(args)] = {
    targetId: args.targetId,
    content: args.content,
    targetReplyId: (args.targetReplyId as string | null | undefined) ?? null,
    internal: (args.internal as boolean | undefined) ?? null,
    updatedAt: Date.now(),
  };
};

const fakeZero = {
  tryMutate: (mutation: RecordedMutation) => {
    mutations.push(mutation);
    if (remote.optimistic) applyOptimistically(mutation);

    return {
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: remote.serverOutcome }),
    };
  },
};

vi.mock("@reintersect/zero", () => ({
  queries: { drafts: { editor: (args: DraftTargetArgs) => ({ args }) } },
  mutators: {
    editorDraft: {
      save: (args: DraftTargetArgs) => ({ mutatorName: "editorDraft.save", args }),
      clear: (args: DraftTargetArgs) => ({ mutatorName: "editorDraft.clear", args }),
    },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => fakeZero,
  useZeroQuery: (request: () => { args: DraftTargetArgs } | undefined) => ({
    get current() {
      const active = request();
      return active === undefined ? undefined : remote.rows[rowKey(active.args)];
    },
    get complete() {
      return request() !== undefined && remote.complete;
    },
    stale: false,
  }),
}));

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

const mountHarness = (
  props: { scope: LocalEditorDraftScope; initialId: string; sync?: boolean },
  auth = createAuthStub(),
) => {
  const component = mount(LocalEditorDraftHarness, {
    props,
    context: auth.context,
    target: document.body,
  });
  mounted.push(component);
  flushSync();
  return component;
};

const unmountHarness = async (component: ReturnType<typeof mountHarness>) => {
  await unmount(component);
  mounted.splice(mounted.indexOf(component), 1);
};

const storedDraft = (key: string) => {
  const raw = localStorage.getItem(`drafts::${key}`);
  return raw === null
    ? undefined
    : (JSON.parse(raw) as {
        content?: unknown;
        updatedAt?: number;
        targetReplyId?: string | null;
        internal?: boolean;
        syncedAt?: number;
      });
};

const storedText = (key: string) => {
  const content = storedDraft(key)?.content as
    | { content?: Array<{ content?: Array<{ text?: string }> }> }
    | undefined;
  return content?.content?.[0]?.content?.[0]?.text;
};

const mutationsNamed = (mutatorName: string) =>
  mutations.filter((mutation) => mutation.mutatorName === mutatorName);

beforeEach(() => {
  remote.complete = false;
  remote.optimistic = true;
  remote.serverOutcome = "success";
  remote.rows = {};
  mutations.splice(0);
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  localStorage.clear();
});

describe("useLocalEditorDraft", () => {
  it("debounces rapid edits into one write with a last-edit timestamp", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const before = Date.now();
      const component = mountHarness({ scope: "reply", initialId: "post1" });

      component.insertText("dra");
      vi.advanceTimersByTime(400);
      component.insertText("ft");
      vi.advanceTimersByTime(400);
      expect(storedText("org1::member1::reply::post1")).toBeUndefined();

      vi.advanceTimersByTime(100);

      expect(storedText("org1::member1::reply::post1")).toBe("draft");
      const { updatedAt } = storedDraft("org1::member1::reply::post1") ?? {};
      expect(updatedAt).toBeGreaterThanOrEqual(before);
      expect(updatedAt).toBeLessThanOrEqual(Date.now());
    } finally {
      vi.useRealTimers();
    }
  });

  it("restores persisted content after destroy and remount", async () => {
    const first = mountHarness({ scope: "reply", initialId: "reply1" });
    first.insertText("kept across remount");
    await unmountHarness(first);

    const second = mountHarness({ scope: "reply", initialId: "reply1" });

    expect(second.editorText()).toBe("kept across remount");
  });

  it("restores a target-only change with the draft after immediate unmount", async () => {
    const first = mountHarness({ scope: "reply", initialId: "post1" });
    first.insertText("belongs in the second thread");
    flushSync(() => first.selectTarget("thread1"));
    flushSync(() => first.selectTarget("thread2"));
    await unmountHarness(first);

    const second = mountHarness({ scope: "reply", initialId: "post1" });

    expect(second.editorText()).toBe("belongs in the second thread");
    expect(second.replyTarget()).toBe("thread2");
  });

  it("persists clearing the target without another document edit", async () => {
    const first = mountHarness({ scope: "reply", initialId: "post1" });
    first.insertText("now for the post");
    flushSync(() => first.selectTarget("thread1"));
    flushSync(() => first.selectTarget(null));
    await unmountHarness(first);

    const second = mountHarness({ scope: "reply", initialId: "post1" });

    expect(second.editorText()).toBe("now for the post");
    expect(second.replyTarget()).toBeNull();
  });

  it.each([false, true])(
    "restores the Internal choice (%s) made after the last edit",
    async (choice) => {
      const first = mountHarness({ scope: "reply", initialId: "post1" });
      first.insertText("keep this choice");
      flushSync(() => first.selectTarget("thread1"));
      flushSync(() => first.chooseInternal(choice));
      await unmountHarness(first);

      expect(storedDraft("org1::member1::reply::post1")?.internal).toBe(choice);

      const second = mountHarness({ scope: "reply", initialId: "post1" });

      expect(second.replyTarget()).toBe("thread1");
      expect(second.internal()).toBe(choice);
    },
  );

  it("leaves an untouched Internal choice to the composer", async () => {
    const first = mountHarness({ scope: "reply", initialId: "post1" });
    first.insertText("no choice made");
    await unmountHarness(first);

    const second = mountHarness({ scope: "reply", initialId: "post1" });

    expect(storedDraft("org1::member1::reply::post1")?.internal).toBeUndefined();
    expect(second.internal()).toBeUndefined();
  });

  it("drops the Internal choice with an emptied draft", async () => {
    const first = mountHarness({ scope: "reply", initialId: "post1" });
    first.insertText("about to clear");
    flushSync(() => first.chooseInternal(true));
    flushSync(() => first.clear());
    await unmountHarness(first);

    const second = mountHarness({ scope: "reply", initialId: "post1" });

    expect(second.internal()).toBeUndefined();
  });

  it.each([false, true])(
    "drops an empty draft's target on leave (cleared: %s)",
    async (cleared) => {
      const first = mountHarness({ scope: "reply", initialId: "post1" });
      flushSync(() => first.selectTarget("thread1"));
      if (cleared) {
        first.insertText("removed draft");
        first.clear();
      }
      expect(first.replyTarget()).toBe("thread1");

      await unmountHarness(first);

      expect(storedDraft("org1::member1::reply::post1")?.targetReplyId).toBeNull();
      const second = mountHarness({ scope: "reply", initialId: "post1" });
      expect(second.editorText()).toBe("");
      expect(second.replyTarget()).toBeNull();
    },
  );

  it.each([{ type: "doc", content: [{ type: "paragraph" }] }, doc("   ")])(
    "ignores stored targets for empty content on mount and post switch: %j",
    (content) => {
      localStorage.setItem(
        "drafts::org1::member1::reply::post1",
        JSON.stringify({ content, updatedAt: Date.now(), targetReplyId: "thread1" }),
      );

      const component = mountHarness({ scope: "reply", initialId: "post1" });
      expect(component.replyTarget()).toBeNull();

      flushSync(() => component.switchId("post2"));
      flushSync(() => component.selectTarget("thread2"));
      flushSync(() => component.switchId("post1"));
      expect(component.replyTarget()).toBeNull();
      expect(storedDraft("org1::member1::reply::post2")?.targetReplyId).toBeNull();
    },
  );

  it("keeps each post's content and target paired across switches", async () => {
    const component = mountHarness({ scope: "reply", initialId: "post1" });
    component.insertText("first post draft");
    flushSync(() => component.selectTarget("thread1"));

    flushSync(() => component.switchId("post2"));
    expect(component.editorText()).toBe("");
    expect(component.replyTarget()).toBeNull();
    component.insertText("second post draft");
    flushSync(() => component.selectTarget("thread2"));

    flushSync(() => component.switchId("post1"));
    expect(component.editorText()).toBe("first post draft");
    expect(component.replyTarget()).toBe("thread1");

    await unmountHarness(component);
    const second = mountHarness({ scope: "reply", initialId: "post2" });
    expect(second.editorText()).toBe("second post draft");
    expect(second.replyTarget()).toBe("thread2");
  });

  it("restores a shipped content-only draft to the post", () => {
    localStorage.setItem(
      "drafts::org1::member1::reply::post1",
      JSON.stringify({ content: doc("existing draft"), updatedAt: Date.now() }),
    );

    const component = mountHarness({ scope: "reply", initialId: "post1" });

    expect(component.editorText()).toBe("existing draft");
    expect(component.replyTarget()).toBeNull();
  });

  it("keeps independent content per id across switches", async () => {
    const component = mountHarness({ scope: "message", initialId: "personA" });
    component.insertText("for A");

    flushSync(() => component.switchId("personB"));
    await Promise.resolve();
    flushSync();
    expect(component.editorText()).toBe("");

    component.insertText("for B");
    flushSync(() => component.switchId("personA"));
    await Promise.resolve();
    flushSync();

    expect(component.editorText()).toBe("for A");
    expect(storedText("org1::member1::message::personA")).toBe("for A");
    expect(storedText("org1::member1::message::personB")).toBe("for B");
  });

  it("flushes pending input on destroy without waiting for the debounce", async () => {
    const component = mountHarness({ scope: "reply", initialId: "post2" });
    component.insertText("typed then torn down");
    await unmountHarness(component);

    expect(storedText("org1::member1::reply::post2")).toBe("typed then torn down");
  });

  it("scopes drafts to the active organization", async () => {
    const auth = createAuthStub();
    const component = mountHarness({ scope: "message", initialId: "personA" }, auth);
    component.insertText("org1 message");

    flushSync(() => auth.switchOrg("org2"));
    await Promise.resolve();
    flushSync();
    expect(component.editorText()).toBe("");

    flushSync(() => auth.switchOrg("org1"));
    await Promise.resolve();
    flushSync();
    expect(component.editorText()).toBe("org1 message");
  });

  it.each([
    { legacySegment: "postReply", scope: "reply" as const },
    { legacySegment: "dms", scope: "message" as const },
  ])(
    "migrates a shipped $legacySegment draft into the $scope scope",
    ({ legacySegment, scope }) => {
      localStorage.setItem(
        `drafts::org1::member1::${legacySegment}::item1`,
        JSON.stringify(doc("legacy draft")),
      );

      const component = mountHarness({ scope, initialId: "item1" });

      expect(component.editorText()).toBe("legacy draft");
      expect(localStorage.getItem(`drafts::org1::member1::${legacySegment}::item1`)).toBeNull();
      expect(storedText(`org1::member1::${scope}::item1`)).toBe("legacy draft");
    },
  );

  it("does not restore retired per-thread drafts into the post composer", () => {
    localStorage.setItem(
      "drafts::org1::member1::threadReply::item1",
      JSON.stringify(doc("retired thread draft")),
    );

    const component = mountHarness({ scope: "reply", initialId: "item1" });

    expect(component.editorText()).toBe("");
    expect(storedText("org1::member1::reply::item1")).toBeUndefined();
  });

  it("prefers an existing new-format draft over a legacy one", () => {
    localStorage.setItem(
      "drafts::org1::member1::reply::item2",
      JSON.stringify({ content: doc("new format"), updatedAt: Date.now() }),
    );
    localStorage.setItem(
      "drafts::org1::member1::postReply::item2",
      JSON.stringify(doc("stale legacy")),
    );

    const component = mountHarness({ scope: "reply", initialId: "item2" });

    expect(component.editorText()).toBe("new format");
    expect(localStorage.getItem("drafts::org1::member1::postReply::item2")).not.toBeNull();
  });
});

describe("synced editor drafts", () => {
  const MINUTE_MS = 60_000;
  const FIFTEEN_DAYS_MS = 15 * 24 * 60 * MINUTE_MS;
  const personKey = "org1::member1::message::personA";

  const seedLocal = (draft: Record<string, unknown>) =>
    localStorage.setItem(`drafts::${personKey}`, JSON.stringify(draft));

  const seedRemote = (text: string, updatedAt: number) => {
    const row = { targetId: "personA", content: doc(text), targetReplyId: null, internal: null };
    remote.rows["message:personA"] = { ...row, updatedAt };
  };

  const settleServer = async () => {
    await Promise.resolve();
    await Promise.resolve();
    flushSync();
  };

  beforeEach(() => {
    remote.complete = true;
  });

  it("restores the local copy first, then takes a newer remote draft", () => {
    remote.complete = false;
    seedLocal({ content: doc("typed on this laptop"), updatedAt: Date.now() - 10 * MINUTE_MS });
    const updatedAt = Date.now() - MINUTE_MS;
    seedRemote("typed on my phone", updatedAt);

    const component = mountHarness({ scope: "message", initialId: "personA" });
    expect(component.editorText()).toBe("typed on this laptop");

    flushSync(() => {
      remote.complete = true;
    });

    expect(component.editorText()).toBe("typed on my phone");
    expect(storedText(personKey)).toBe("typed on my phone");
    expect(storedDraft(personKey)?.syncedAt).toBe(updatedAt);
    expect(mutations).toEqual([]);
  });

  it("keeps a newer local draft over an older remote one and saves it", () => {
    seedLocal({ content: doc("newer on this laptop"), updatedAt: Date.now() - MINUTE_MS });
    seedRemote("older on my phone", Date.now() - 10 * MINUTE_MS);

    const component = mountHarness({ scope: "message", initialId: "personA" });

    expect(component.editorText()).toBe("newer on this laptop");
    expect(mutationsNamed("editorDraft.save")).toMatchObject([
      { args: { scope: "message", targetId: "personA", teamId: "team1" } },
    ]);
  });

  it("brings a remote draft into an empty composer", () => {
    seedRemote("started on my phone", Date.now() - MINUTE_MS);

    const component = mountHarness({ scope: "message", initialId: "personA" });

    expect(component.editorText()).toBe("started on my phone");
  });

  it("saves after 1.5s idle, and every 5s at most while typing continues", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      const component = mountHarness({ scope: "message", initialId: "personA" });

      component.insertText("h");
      vi.advanceTimersByTime(1400);
      expect(mutationsNamed("editorDraft.save")).toHaveLength(0);
      vi.advanceTimersByTime(100);
      expect(mutationsNamed("editorDraft.save")).toHaveLength(1);

      for (const letter of ["e", "l", "l", "o", " ", "!"]) {
        component.insertText(letter);
        vi.advanceTimersByTime(1000);
      }

      expect(mutationsNamed("editorDraft.save")).toHaveLength(2);
      vi.advanceTimersByTime(1500);
      expect(mutationsNamed("editorDraft.save")).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("clears the remote draft the moment the composer empties on send", async () => {
    seedRemote("about to send", Date.now() - MINUTE_MS);
    const component = mountHarness({ scope: "message", initialId: "personA" });

    flushSync(() => component.clear());

    expect(mutationsNamed("editorDraft.clear")).toMatchObject([
      { args: { scope: "message", targetId: "personA" } },
    ]);
    expect(mutationsNamed("editorDraft.save")).toHaveLength(0);

    await unmountHarness(component);
    expect(storedText(personKey)).toBeUndefined();
  });

  it("does not overwrite unsaved typing when another device saves", () => {
    seedRemote("first version", Date.now() - 10 * MINUTE_MS);
    const component = mountHarness({ scope: "message", initialId: "personA" });

    component.insertText("still typing ");
    flushSync(() => seedRemote("from my phone", Date.now()));

    expect(component.editorText()).toContain("still typing");
    expect(component.editorText()).toContain("first version");
  });

  it("takes another device's newer draft while this composer is untouched", () => {
    seedRemote("first version", Date.now() - 10 * MINUTE_MS);
    const component = mountHarness({ scope: "message", initialId: "personA" });

    flushSync(() => seedRemote("from my phone", Date.now()));

    expect(component.editorText()).toBe("from my phone");
  });

  it("empties an untouched composer when another device sends the message", () => {
    seedRemote("sent from my phone", Date.now() - MINUTE_MS);
    const component = mountHarness({ scope: "message", initialId: "personA" });

    flushSync(() => {
      remote.rows["message:personA"] = undefined;
    });

    expect(component.editorText()).toBe("");
    expect(storedText(personKey)).toBeUndefined();
  });

  it("keeps the text when the server rejects a save", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      remote.serverOutcome = "error";
      const component = mountHarness({ scope: "message", initialId: "personA" });

      component.insertText("keep me");
      vi.advanceTimersByTime(1500);
      flushSync();
      await settleServer();
      flushSync(() => {
        remote.rows["message:personA"] = undefined;
      });

      expect(component.editorText()).toBe("keep me");
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores and clears a remote draft older than two weeks", () => {
    seedRemote("long forgotten", Date.now() - FIFTEEN_DAYS_MS);

    const component = mountHarness({ scope: "message", initialId: "personA" });

    expect(component.editorText()).toBe("");
    expect(mutationsNamed("editorDraft.clear")).toHaveLength(1);
  });

  it("drops a local draft older than two weeks when the composer opens", () => {
    seedLocal({ content: doc("long forgotten"), updatedAt: Date.now() - FIFTEEN_DAYS_MS });

    const component = mountHarness({ scope: "message", initialId: "personA" });

    expect(component.editorText()).toBe("");
    expect(storedText(personKey)).toBeUndefined();
  });

  it("keeps a draft for a chat that does not exist yet on this device", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const component = mountHarness({ scope: "agentPrompt", initialId: "newchat", sync: false });

      component.insertText("not sent yet");
      vi.advanceTimersByTime(6000);
      await unmountHarness(component);

      expect(mutations).toEqual([]);
      expect(storedText("org1::member1::agentPrompt::newchat")).toBe("not sent yet");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("sweepStaleLocalEditorDrafts", () => {
  const FIFTEEN_DAYS_MS = 15 * 24 * 60 * 60 * 1000;

  it("removes drafts untouched for two weeks and keeps fresh ones", () => {
    localStorage.setItem(
      "drafts::org1::member1::reply::stale",
      JSON.stringify({ content: doc("old"), updatedAt: Date.now() - FIFTEEN_DAYS_MS }),
    );
    localStorage.setItem(
      "drafts::org1::member1::message::fresh",
      JSON.stringify({ content: doc("new"), updatedAt: Date.now() }),
    );

    sweepStaleLocalEditorDrafts();

    expect(localStorage.getItem("drafts::org1::member1::reply::stale")).toBeNull();
    expect(storedText("org1::member1::message::fresh")).toBe("new");
  });

  it.each(["postReply", "threadReply"])("stamps shipped %s drafts so they age out", (kind) => {
    const before = Date.now();
    localStorage.setItem(`drafts::org1::member1::${kind}::unopened`, JSON.stringify(doc("legacy")));

    sweepStaleLocalEditorDrafts();

    const stamped = storedDraft(`org1::member1::${kind}::unopened`);
    expect(storedText(`org1::member1::${kind}::unopened`)).toBe("legacy");
    expect(stamped?.updatedAt).toBeGreaterThanOrEqual(before);
  });

  it("removes unparseable and null draft values", () => {
    localStorage.setItem("drafts::org1::member1::dms::empty", "null");
    localStorage.setItem("drafts::org1::member1::reply::corrupt", "{not json");

    sweepStaleLocalEditorDrafts();

    expect(localStorage.getItem("drafts::org1::member1::dms::empty")).toBeNull();
    expect(localStorage.getItem("drafts::org1::member1::reply::corrupt")).toBeNull();
  });

  it("schedules off the mount path and supports cancellation", () => {
    vi.useFakeTimers();
    try {
      localStorage.setItem("drafts::org1::member1::dms::junk", "null");

      const cancelFirst = scheduleStaleLocalEditorDraftSweep();
      cancelFirst();
      vi.runAllTimers();
      expect(localStorage.getItem("drafts::org1::member1::dms::junk")).not.toBeNull();

      scheduleStaleLocalEditorDraftSweep();
      expect(localStorage.getItem("drafts::org1::member1::dms::junk")).not.toBeNull();
      vi.runAllTimers();
      expect(localStorage.getItem("drafts::org1::member1::dms::junk")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves composer and unrecognized keys alone", () => {
    localStorage.setItem("drafts::org1::member1::composer::post", JSON.stringify({ id: "x" }));
    localStorage.setItem(
      "drafts::org1::member1::composer::title",
      JSON.stringify(doc("legacy composer title")),
    );
    localStorage.setItem("unrelated", "value");

    sweepStaleLocalEditorDrafts();

    expect(localStorage.getItem("drafts::org1::member1::composer::post")).not.toBeNull();
    expect(localStorage.getItem("drafts::org1::member1::composer::title")).not.toBeNull();
    expect(localStorage.getItem("unrelated")).toBe("value");
  });
});

describe("stashLocalEditorDraft", () => {
  const stashKey = "org1::member1::agentPrompt::conversation1";
  const stashTarget = {
    scope: "agentPrompt" as const,
    orgId: "org1",
    memberId: "member1",
    id: "conversation1",
  };

  it("stashes a rejected prompt into an untouched key", () => {
    stashLocalEditorDraft({ ...stashTarget, content: doc("rejected prompt") });

    expect(storedText(stashKey)).toBe("rejected prompt");
  });

  it("overwrites a stored draft whose document has no text", () => {
    localStorage.setItem(
      `drafts::${stashKey}`,
      JSON.stringify({
        content: { type: "doc", content: [{ type: "paragraph" }] },
        updatedAt: Date.now(),
      }),
    );

    stashLocalEditorDraft({ ...stashTarget, content: doc("rejected prompt") });

    expect(storedText(stashKey)).toBe("rejected prompt");
  });

  it("keeps text typed after the send instead of clobbering it", () => {
    localStorage.setItem(
      `drafts::${stashKey}`,
      JSON.stringify({ content: doc("typed since sending"), updatedAt: Date.now() }),
    );

    stashLocalEditorDraft({ ...stashTarget, content: doc("rejected prompt") });

    expect(storedText(stashKey)).toBe("typed since sending");
  });

  it("stamps the stashed envelope with the current time", () => {
    const before = Date.now();

    stashLocalEditorDraft({ ...stashTarget, content: doc("rejected prompt") });

    const { updatedAt } = storedDraft(stashKey) ?? {};
    expect(updatedAt).toBeGreaterThanOrEqual(before);
    expect(updatedAt).toBeLessThanOrEqual(Date.now());
  });
});
