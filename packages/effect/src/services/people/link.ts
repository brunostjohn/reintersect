import type { Person } from "@reintersect/database/generatedClient";
import type { UpsertPersonByEmailOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { Persons } from "./service";

const suggestMergesFor = (persons: Persons, person: Person) =>
  persons.suggestMerges(person.id).pipe(
    Effect.catchAll((error) =>
      Effect.logWarning("Couldn't suggest merges for a linked person", {
        personId: person.id,
        error: error._tag,
      }),
    ),
  );

export const linkPersonByEmail = Effect.fn("Persons.linkByEmail")(function* (
  options: UpsertPersonByEmailOptions,
) {
  const persons = yield* Effect.serviceOption(Persons);

  return yield* Effect.transposeMapOption(persons, (service) =>
    Effect.tap(service.upsertByEmail(options), (person) => suggestMergesFor(service, person)),
  );
});

export const linkExternalPersonByEmail = Effect.fn("Persons.linkExternalByEmail")(function* (
  options: UpsertPersonByEmailOptions,
) {
  const db = yield* PrismaService;
  const persons = yield* Effect.serviceOption(Persons);

  const email = options.email.trim().toLowerCase();
  const member = yield* db.member.findFirst({
    where: {
      organizationId: options.organizationId,
      user: { email: { equals: email, mode: "insensitive" } },
    },
    select: { id: true },
  });

  if (member !== null) return Option.none<Person>();

  const linked = yield* Effect.transposeMapOption(persons, (service) =>
    service.upsertByEmail({ ...options, email }).pipe(
      Effect.map(Option.liftPredicate(({ kind }: Person) => kind === "external")),
      Effect.tap((external) =>
        Effect.transposeMapOption(external, (person) => suggestMergesFor(service, person)),
      ),
    ),
  );

  return Option.flatten(linked);
});
