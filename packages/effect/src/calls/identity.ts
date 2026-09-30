import type { ParsedCallIdentity } from "./types";
import { Option, pipe, Schema } from "effect";

const CallIdentityKindSchema = Schema.Literal("member", "guest", "agent");

const IDENTITY_PATTERN = /^([a-z]+):(\S+)$/;

export const memberIdentity = (memberId: string) => `member:${memberId}`;

export const guestIdentity = (participantId: string) => `guest:${participantId}`;

export const agentIdentity = (id: string) => `agent:${id}`;

export const parseCallIdentity = (identity: string): Option.Option<ParsedCallIdentity> =>
  pipe(
    Option.fromNullable(IDENTITY_PATTERN.exec(identity)),
    Option.flatMap(([, kind, id]) =>
      pipe(
        Schema.decodeUnknownOption(CallIdentityKindSchema)(kind),
        Option.map((decoded) => ({ kind: decoded, id })),
      ),
    ),
  );
