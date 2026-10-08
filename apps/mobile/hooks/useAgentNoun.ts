import { m } from "@reintersect/copy/messages";
import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";
import { auth } from "@/lib/auth";

export type AgentNoun = "agent" | "clanker" | "meeseeks";

const DEFAULT_NOUN: AgentNoun = "agent";
const listeners = new Set<() => void>();
const storageKey = (userId: string) => `reintersect.preferences.agent-noun.${userId}`;

const readNoun = (userId: string | undefined): AgentNoun => {
  if (!userId) return DEFAULT_NOUN;
  try {
    const saved = SecureStore.getItem(storageKey(userId));
    if (saved === "clanker" || saved === "meeseeks") return saved;
  } catch {
    return DEFAULT_NOUN;
  }
  return DEFAULT_NOUN;
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const formsFor = (noun: AgentNoun) => {
  const titlePlural = {
    agent: m.settings_user_preferences_noun_agents(),
    clanker: m.settings_user_preferences_noun_clankers(),
    meeseeks: m.settings_user_preferences_noun_meeseeks(),
  }[noun];
  const title = {
    agent: m.mobile_agent_noun_agent_title(),
    clanker: m.mobile_agent_noun_clanker_title(),
    meeseeks: m.mobile_agent_noun_meeseeks_title(),
  }[noun];
  const indefinite = {
    agent: m.mobile_agent_noun_agent_indefinite(),
    clanker: m.mobile_agent_noun_clanker_indefinite(),
    meeseeks: m.mobile_agent_noun_meeseeks_indefinite(),
  }[noun];
  return {
    title,
    titlePlural,
    lower: title.toLocaleLowerCase(),
    lowerPlural: titlePlural.toLocaleLowerCase(),
    indefinite,
  };
};

export const useAgentNoun = () => {
  const userId = auth.useSession().data?.user.id;
  const current = useSyncExternalStore(
    subscribe,
    () => readNoun(userId),
    () => DEFAULT_NOUN,
  );
  const choose = async (noun: AgentNoun) => {
    if (!userId) return;
    await SecureStore.setItemAsync(storageKey(userId), noun);
    for (const listener of listeners) listener();
  };
  return { current, choose, ...formsFor(current) };
};
