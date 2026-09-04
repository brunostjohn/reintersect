import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AGENT_NOUN_STORAGE_PREFIX,
  agentNounStorageKey,
  DEFAULT_AGENT_NOUN,
  useAgentNoun,
} from "$lib/preferences/agentNoun.svelte";

const replayWrites = () => {
  vi.mocked(localStorage.getItem).mockImplementation(
    (key) =>
      [...vi.mocked(localStorage.setItem).mock.calls]
        .reverse()
        .find(([storedKey]) => storedKey === key)?.[1] ?? null,
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  replayWrites();
});

describe("agentNounStorageKey", () => {
  it("scopes the key to the user so a shared browser keeps choices apart", () => {
    expect(agentNounStorageKey("user_abc")).toBe(`${AGENT_NOUN_STORAGE_PREFIX}::user_abc`);
  });
});

describe("useAgentNoun", () => {
  it("hands every caller the same store", () => {
    expect(useAgentNoun()).toBe(useAgentNoun());
  });

  it("reads agent wording before any user is bound", () => {
    const store = useAgentNoun();

    expect(store.current).toBe(DEFAULT_AGENT_NOUN);
    expect(store.lower).toBe("agent");
    expect(store.lowerPlural).toBe("agents");
    expect(store.title).toBe("Agent");
    expect(store.titlePlural).toBe("Agents");
    expect(store.indefinite).toBe("an agent");
  });

  it("persists a chosen noun and exposes every clanker form", () => {
    const store = useAgentNoun();
    store.bindUser("user_persists");

    store.set("clanker");

    expect(store.current).toBe("clanker");
    expect(store.lower).toBe("clanker");
    expect(store.lowerPlural).toBe("clankers");
    expect(store.title).toBe("Clanker");
    expect(store.titlePlural).toBe("Clankers");
    expect(store.indefinite).toBe("a clanker");
    expect(localStorage.setItem).toHaveBeenCalledWith(
      agentNounStorageKey("user_persists"),
      '"clanker"',
    );
  });

  it("persists a chosen noun and exposes every meeseeks form", () => {
    const store = useAgentNoun();
    store.bindUser("user_meeseeks");

    store.set("meeseeks");

    expect(store.current).toBe("meeseeks");
    expect(store.lower).toBe("meeseeks");
    expect(store.lowerPlural).toBe("meeseeks");
    expect(store.title).toBe("Meeseeks");
    expect(store.titlePlural).toBe("Meeseeks");
    expect(store.indefinite).toBe("a meeseeks");
    expect(localStorage.setItem).toHaveBeenCalledWith(
      agentNounStorageKey("user_meeseeks"),
      '"meeseeks"',
    );
  });

  it("does not carry one user's choice over to the next", () => {
    const store = useAgentNoun();
    store.bindUser("user_first");
    store.set("clanker");

    store.bindUser("user_second");

    expect(store.current).toBe(DEFAULT_AGENT_NOUN);
  });

  it("falls back to the default when storage holds an unknown noun", () => {
    vi.mocked(localStorage.getItem).mockReturnValue('"toaster"');

    const store = useAgentNoun();
    store.bindUser("user_garbage");

    expect(store.current).toBe(DEFAULT_AGENT_NOUN);
    expect(store.titlePlural).toBe("Agents");
  });
});
