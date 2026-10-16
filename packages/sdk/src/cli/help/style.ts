import type { HelpStyle } from "./types";
import { Config, identity, Option } from "effect";

const sgr = (open: number, close: number) => (text: string) =>
  `\u001B[${open}m${text}\u001B[${close}m`;

const PLAIN_STYLE: HelpStyle = { heading: identity, accent: identity, dim: identity };

const ANSI_STYLE: HelpStyle = { heading: sgr(1, 22), accent: sgr(36, 39), dim: sgr(2, 22) };

export const NoColorConfig = Config.string("NO_COLOR").pipe(
  Config.option,
  Config.map(Option.exists((value) => value !== "")),
);

export const helpStyleFor = (color: boolean) => (color ? ANSI_STYLE : PLAIN_STYLE);
