import type { ProposalChannel } from "./types.ts";
import { Option, pipe } from "effect";

export const DEFAULT_CIRCLE_EMOJI = "💬";

export const EPHEMERAL_CHANNEL_PATTERN =
  /^(incident|inc|sev\d*|outage|war-?room|postmortem|launch|proj|project|rfc)[-_]/i;

const EPHEMERAL_ALIASES: Readonly<Record<string, string>> = { inc: "incident" };

export const ephemeralHint = (channel: Pick<ProposalChannel, "name">) =>
  pipe(
    Option.fromNullable(EPHEMERAL_CHANNEL_PATTERN.exec(channel.name)),
    Option.flatMap(([, token]) => Option.fromNullable(token)),
    Option.map((token) => token.toLowerCase()),
    Option.map((token) => EPHEMERAL_ALIASES[token] ?? token),
  );
