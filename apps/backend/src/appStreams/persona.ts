import type { Prisma } from "@reintersect/database";
import type { AppStreamPersona } from "./types";
import { createHash } from "node:crypto";
import { Option } from "effect";

export const streamPersonaKey = ({ displayName, avatarUrl }: AppStreamPersona) =>
  Option.isNone(displayName) && Option.isNone(avatarUrl)
    ? ""
    : createHash("sha256")
        .update(
          `${Option.getOrElse(displayName, () => "")}\u0000${Option.getOrElse(avatarUrl, () => "")}`,
        )
        .digest("hex")
        .slice(0, 32);

export const streamPersonaUpsertArgs = (appStreamId: string, persona: AppStreamPersona) => {
  const personaKey = streamPersonaKey(persona);
  const identity = {
    displayName: Option.getOrNull(persona.displayName),
    avatarUrl: Option.getOrNull(persona.avatarUrl),
  };

  return {
    where: { appStreamId_personaKey: { appStreamId, personaKey } },
    create: { kind: "app", appStreamId, personaKey, ...identity },
    update: identity,
    select: { id: true },
  } satisfies Prisma.ActorUpsertArgs;
};
