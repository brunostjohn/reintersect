import type { AgentCallPerson } from "./types";
import { Array } from "effect";

export const personLabel = ({ name, guest }: AgentCallPerson) => (guest ? `${name} (guest)` : name);

export const citeText = (cites: ReadonlyArray<string>) =>
  Array.isNonEmptyReadonlyArray(cites) ? ` [${cites.join(", ")}]` : "";

export const heading = (level: number, text: string) => `${"#".repeat(level)} ${text}`;
