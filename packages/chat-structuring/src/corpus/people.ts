import type { ChatScriptSource } from "#script/index";

export const FOUNDING_TEAM: ChatScriptSource["people"] = [
  { id: "ada", name: "Ada", kind: "member" },
  { id: "kai", name: "Kai", kind: "member" },
  { id: "mira", name: "Mira", kind: "member" },
  { id: "theo", name: "Theo", kind: "member" },
];

export const ENGINEERING_TEAM: ChatScriptSource["people"] = [
  ...FOUNDING_TEAM,
  { id: "juno", name: "Juno", kind: "member" },
];

export const TEAM_WITH_AGENT: ChatScriptSource["people"] = [
  ...FOUNDING_TEAM,
  { id: "reintersect", name: "Reintersect", kind: "agent" },
];

export const COMPANY_TEAM: ChatScriptSource["people"] = [
  ...ENGINEERING_TEAM,
  { id: "noor", name: "Noor", kind: "member" },
];

export const COMPANY_WITH_AGENT: ChatScriptSource["people"] = [
  ...COMPANY_TEAM,
  { id: "reintersect", name: "Reintersect", kind: "agent" },
];
