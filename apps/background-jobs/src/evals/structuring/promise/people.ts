import type { PromisePerson } from "#evals/structuring/promise/types";

const member = (name: string): PromisePerson => ({ name, kind: "member" });

const AGENT: PromisePerson = { name: "Reintersect", kind: "agent" };

export const TUNING_PEOPLE: Readonly<Record<string, PromisePerson>> = {
  ada: member("Ada"),
  kai: member("Kai"),
  mira: member("Mira"),
  theo: member("Theo"),
  juno: member("Juno"),
  noor: member("Noor"),
  reintersect: AGENT,
};

export const HELDOUT_PEOPLE: Readonly<Record<string, PromisePerson>> = {
  anouk: member("Anouk"),
  brigid: member("Brigid"),
  cosimo: member("Cosimo"),
  delphine: member("Delphine"),
  emrys: member("Emrys"),
  farid: member("Farid"),
  greer: member("Greer"),
  hallie: member("Hallie"),
  ivo: member("Ivo"),
  kenji: member("Kenji"),
  lorcan: member("Lorcan"),
  marisol: member("Marisol"),
  niamh: member("Niamh"),
  oskar: member("Oskar"),
  pilar: member("Pilar"),
  saoirse: member("Saoirse"),
  tariq: member("Tariq"),
  uma: member("Uma"),
  wren: member("Wren"),
  zeno: member("Zeno"),
  reintersect: AGENT,
};
