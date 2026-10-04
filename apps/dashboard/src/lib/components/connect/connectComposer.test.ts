import { describe, expect, it } from "vitest";
import {
  connectComposerInternal,
  connectComposerLive,
  connectComposerLock,
  connectComposerReach,
  connectThreadAnswer,
} from "$lib/components/connect/connectComposer";

const SHARED_ROOT = { author: { kind: "member" } };

describe("connectComposerLive", () => {
  it("treats an external circle as connected until its connection loads", () => {
    expect(connectComposerLive({ external: true, complete: false, live: undefined })).toBe(true);
    expect(connectComposerLive({ external: true, complete: false, live: false })).toBe(true);
  });

  it("follows the loaded connection once it is known", () => {
    expect(connectComposerLive({ external: true, complete: true, live: undefined })).toBe(false);
    expect(connectComposerLive({ external: true, complete: true, live: true })).toBe(true);
  });

  it("never treats a circle that is not external as connected while it loads", () => {
    expect(connectComposerLive({ external: false, complete: false, live: undefined })).toBe(false);
    expect(connectComposerLive({ external: false, complete: false, live: true })).toBe(true);
  });
});

describe("connectComposerReach", () => {
  it("shares a reply in a live connection whose root crossed", () => {
    expect(connectComposerReach({ live: true, root: SHARED_ROOT })).toBe("shared");
    expect(
      connectComposerReach({
        live: true,
        root: { ...SHARED_ROOT, author: { kind: "external" } },
        target: { internal: false, author: { kind: "external" } },
      }),
    ).toBe("shared");
  });

  it("keeps everything local while the circle is not live", () => {
    expect(connectComposerReach({ live: false, root: SHARED_ROOT })).toBe("local");
  });

  it.each(["member", "external"])(
    "shares a conversation a %s author started, which the read-only link shows before it crosses",
    (kind) => {
      expect(connectComposerReach({ live: true, root: { author: { kind } } })).toBe("shared");
    },
  );

  it("treats a conversation as shared until its root author loads", () => {
    expect(connectComposerReach({ live: true, root: {} })).toBe("shared");
  });

  it.each(["app", "agent", "imported"])(
    "never shares a conversation a %s author started",
    (kind) => {
      expect(connectComposerReach({ live: true, root: { ...SHARED_ROOT, author: { kind } } })).toBe(
        "local",
      );
    },
  );

  it("locks the composer under an internal note", () => {
    expect(
      connectComposerReach({
        live: true,
        root: SHARED_ROOT,
        target: { internal: true, author: { kind: "member" } },
      }),
    ).toBe("internal");
  });

  it("locks the composer under an agent reply", () => {
    expect(
      connectComposerReach({
        live: true,
        root: SHARED_ROOT,
        target: { internal: false, author: { kind: "agent" } },
      }),
    ).toBe("agent");
  });

  it.each(["app", "imported"])(
    "shares a thread under a %s reply the read-only link shows",
    (kind) => {
      expect(
        connectComposerReach({
          live: true,
          root: SHARED_ROOT,
          target: { internal: false, author: { kind } },
        }),
      ).toBe("shared");
    },
  );

  it("shares while a target is still loading its author", () => {
    expect(
      connectComposerReach({ live: true, root: SHARED_ROOT, target: { internal: false } }),
    ).toBe("shared");
  });
});

describe("connectComposerLock", () => {
  it("locks a shared reply internal while it mentions the agent", () => {
    expect(connectComposerLock({ reach: "shared", mentionsAgent: true })).toBe("mention");
  });

  it("leaves a shared reply to the person while it does not mention the agent", () => {
    expect(connectComposerLock({ reach: "shared", mentionsAgent: false })).toBeUndefined();
  });

  it("changes nothing for a mention in a circle that is not connected", () => {
    expect(connectComposerLock({ reach: "local", mentionsAgent: true })).toBeUndefined();
  });

  it.each(["internal", "agent"] as const)(
    "keeps the %s thread lock whether or not the reply mentions the agent",
    (reach) => {
      expect(connectComposerLock({ reach, mentionsAgent: true })).toBe(reach);
      expect(connectComposerLock({ reach, mentionsAgent: false })).toBe(reach);
    },
  );

  it("locks a reply that mentions the agent under a person's shared reply", () => {
    const reach = connectComposerReach({
      live: true,
      root: SHARED_ROOT,
      target: { internal: false, author: { kind: "member" } },
    });

    expect(connectComposerLock({ reach, mentionsAgent: true })).toBe("mention");
  });
});

describe("connectThreadAnswer", () => {
  it("finds an agent answer among the thread's replies", () => {
    expect(
      connectThreadAnswer({
        id: "reply-1",
        replies: [{ author: { kind: "member" } }, { author: { kind: "agent" } }],
      }),
    ).toEqual({ targetId: "reply-1", agentAnswered: true });
  });

  it("finds none in a thread only people answered", () => {
    expect(
      connectThreadAnswer({
        id: "reply-1",
        replies: [{ author: { kind: "member" } }, { author: { kind: "external" } }, {}],
      }),
    ).toEqual({ targetId: "reply-1", agentAnswered: false });
  });
});

describe("connectComposerInternal", () => {
  const AGENT_ANSWERED = { targetId: "reply-1", agentAnswered: true };
  const PEOPLE_ONLY = { targetId: "reply-1", agentAnswered: false };
  const SHARED_THREAD = {
    reach: "shared" as const,
    targetId: "reply-1",
    choice: undefined,
    resolveOnSend: false,
  };

  it("starts a reply internal in a thread the agent answered", () => {
    expect(connectComposerInternal({ ...SHARED_THREAD, answer: AGENT_ANSWERED })).toEqual({
      agentAnswered: true,
      internal: true,
    });
  });

  it("leaves a reply shared in a thread only people answered", () => {
    expect(connectComposerInternal({ ...SHARED_THREAD, answer: PEOPLE_ONLY })).toEqual({
      agentAnswered: false,
      internal: false,
    });
  });

  it("leaves a reply shared while the thread is still loading", () => {
    expect(connectComposerInternal({ ...SHARED_THREAD, answer: undefined })).toEqual({
      agentAnswered: false,
      internal: false,
    });
  });

  it("ignores an answer decided for another thread", () => {
    expect(
      connectComposerInternal({
        ...SHARED_THREAD,
        answer: { targetId: "reply-2", agentAnswered: true },
      }),
    ).toEqual({ agentAnswered: false, internal: false });
  });

  it("leaves a direct reply to the agent locked instead of defaulting it", () => {
    const reach = connectComposerReach({
      live: true,
      root: SHARED_ROOT,
      target: { internal: false, author: { kind: "agent" } },
    });

    expect(reach).toBe("agent");
    expect(connectComposerInternal({ ...SHARED_THREAD, reach, answer: AGENT_ANSWERED })).toEqual({
      agentAnswered: false,
      internal: false,
    });
  });

  it("changes nothing in a circle that is not connected", () => {
    const reach = connectComposerReach({ live: false, root: SHARED_ROOT });

    expect(connectComposerInternal({ ...SHARED_THREAD, reach, answer: AGENT_ANSWERED })).toEqual({
      agentAnswered: false,
      internal: false,
    });
  });

  it("keeps the person's switch-off for the thread they made it in", () => {
    expect(
      connectComposerInternal({
        ...SHARED_THREAD,
        answer: AGENT_ANSWERED,
        choice: { targetId: "reply-1", internal: false },
      }),
    ).toEqual({ agentAnswered: true, chosen: false, internal: false });
  });

  it("decides again when a switch-off was made in another thread", () => {
    expect(
      connectComposerInternal({
        ...SHARED_THREAD,
        answer: AGENT_ANSWERED,
        choice: { targetId: null, internal: false },
      }),
    ).toEqual({ agentAnswered: true, internal: true });
  });

  it("carries a reply the person made internal into another thread", () => {
    expect(
      connectComposerInternal({
        ...SHARED_THREAD,
        answer: PEOPLE_ONLY,
        choice: { targetId: "reply-2", internal: true },
      }),
    ).toEqual({ agentAnswered: false, chosen: true, internal: true });
  });

  it("yields to reply-and-resolve picked before the thread loaded", () => {
    expect(
      connectComposerInternal({ ...SHARED_THREAD, answer: AGENT_ANSWERED, resolveOnSend: true }),
    ).toEqual({ agentAnswered: true, internal: false });
  });
});
