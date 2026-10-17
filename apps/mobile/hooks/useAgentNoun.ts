import { m } from "@reintersect/copy/messages";
import { Schema } from "effect";
import { auth } from "@/lib/auth";
import { createPreferenceStore, usePreference } from "@/lib/preferenceStore";

const AgentNounSchema = Schema.Literal("agent", "clanker", "meeseeks");

export type AgentNoun = typeof AgentNounSchema.Type;

const agentNouns = createPreferenceStore({ schema: AgentNounSchema, fallback: "agent" });

const storageKey = (userId: string | undefined) =>
  `reintersect::preferences::agent-noun::${userId ?? ""}`;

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

const nounForms = new Map<AgentNoun, ReturnType<typeof formsFor>>();

const cachedForms = (noun: AgentNoun) => {
  const cached = nounForms.get(noun);
  if (cached) return cached;

  const forms = formsFor(noun);
  nounForms.set(noun, forms);

  return forms;
};

export const useAgentNoun = () => {
  const userId = auth.useSession().data?.user.id;
  const current = usePreference(agentNouns, storageKey(userId));
  const choose = (noun: AgentNoun) => !!userId && agentNouns.write(storageKey(userId), noun);

  return { current, choose, ...cachedForms(current) };
};
