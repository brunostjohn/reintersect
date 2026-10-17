import type { AppStreamPersona } from "./types";
import { createHash } from "node:crypto";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";

export const streamPersonaKey = ({ displayName, avatarUrl }: AppStreamPersona) =>
  Option.isNone(displayName) && Option.isNone(avatarUrl)
    ? ""
    : createHash("sha256")
        .update(
          `${Option.getOrElse(displayName, () => "")}\u0000${Option.getOrElse(avatarUrl, () => "")}`,
        )
        .digest("hex")
        .slice(0, 32);

export const ensureStreamPersona = Effect.fn("appStreams.ensureStreamPersona")(function* (
  appStreamId: string,
  persona: AppStreamPersona,
) {
  const db = yield* PrismaService;

  const personaKey = streamPersonaKey(persona);
  const identity = {
    displayName: Option.getOrNull(persona.displayName),
    avatarUrl: Option.getOrNull(persona.avatarUrl),
  };
  const existing = yield* db.actor
    .findUnique({
      where: { appStreamId_personaKey: { appStreamId, personaKey } },
      select: { id: true, displayName: true, avatarUrl: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  return yield* Option.match(existing, {
    onNone: () =>
      db.actor.create({
        data: { kind: "app", appStreamId, personaKey, ...identity },
        select: { id: true },
      }),
    onSome: (actor) =>
      db.actor.update({ where: { id: actor.id }, data: identity, select: { id: true } }).pipe(
        Effect.when(
          () =>
            actor.displayName !== identity.displayName || actor.avatarUrl !== identity.avatarUrl,
        ),
        Effect.as({ id: actor.id }),
      ),
  });
});
