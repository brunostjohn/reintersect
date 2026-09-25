// i18n-ignore-file: product terminology preference values
import { Schema } from "effect";
import { PersistedState } from "runed";
import { type AgentNoun, type AgentNounForms, AgentNounSchema } from "$lib/preferences/types";

export const AGENT_NOUN_STORAGE_PREFIX = "reintersect::preferences::agent-noun";

export const DEFAULT_AGENT_NOUN: AgentNoun = "agent";

export const AGENT_NOUN_FORMS: Record<AgentNoun, AgentNounForms> = {
  agent: {
    lower: "agent",
    lowerPlural: "agents",
    title: "Agent",
    titlePlural: "Agents",
    indefinite: "an agent",
  },
  clanker: {
    lower: "clanker",
    lowerPlural: "clankers",
    title: "Clanker",
    titlePlural: "Clankers",
    indefinite: "a clanker",
  },
  meeseeks: {
    lower: "meeseeks",
    lowerPlural: "meeseeks",
    title: "Meeseeks",
    titlePlural: "Meeseeks",
    indefinite: "a meeseeks",
  },
};

export const agentNounStorageKey = (userId: string) => `${AGENT_NOUN_STORAGE_PREFIX}::${userId}`;

class AgentNounStore {
  #userId: string | null = null;
  #stored = $state<PersistedState<unknown> | null>(null);

  bindUser(userId: string) {
    if (this.#userId === userId) return;

    this.#userId = userId;
    this.#stored = new PersistedState<unknown>(agentNounStorageKey(userId), DEFAULT_AGENT_NOUN);
  }

  get current() {
    const stored = this.#stored?.current;

    return Schema.is(AgentNounSchema)(stored) ? stored : DEFAULT_AGENT_NOUN;
  }

  set(noun: AgentNoun) {
    if (this.#stored) this.#stored.current = noun;
  }

  get lower() {
    return AGENT_NOUN_FORMS[this.current].lower;
  }

  get lowerPlural() {
    return AGENT_NOUN_FORMS[this.current].lowerPlural;
  }

  get title() {
    return AGENT_NOUN_FORMS[this.current].title;
  }

  get titlePlural() {
    return AGENT_NOUN_FORMS[this.current].titlePlural;
  }

  get indefinite() {
    return AGENT_NOUN_FORMS[this.current].indefinite;
  }
}

const agentNounStore = new AgentNounStore();

export const useAgentNoun = () => agentNounStore;
