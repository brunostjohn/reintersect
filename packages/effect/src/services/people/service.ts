import type {
  CreateExternalPersonOptions,
  MergePersonsOptions,
  UpsertPersonByEmailOptions,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { Voiceprints } from "#services/voiceprints/index";
import {
  createExternalPerson,
  ensureMemberPerson,
  resolvePerson,
  upsertPersonByEmail,
} from "./identity";
import { mergePersons } from "./merge";
import { suggestMerges } from "./suggestions";

export class Persons extends Effect.Service<Persons>()("@reintersect/effect/services/Persons", {
  dependencies: [Voiceprints.Default],
  effect: Effect.gen(function* () {
    const db = yield* PrismaService;
    const voiceprints = yield* Voiceprints;

    const withServices = <A, E>(effect: Effect.Effect<A, E, PrismaService | Voiceprints>) =>
      effect.pipe(
        Effect.provideService(PrismaService, db),
        Effect.provideService(Voiceprints, voiceprints),
      );

    return {
      ensureMemberPerson: (memberId: string) => withServices(ensureMemberPerson(memberId)),
      upsertByEmail: (options: UpsertPersonByEmailOptions) =>
        withServices(upsertPersonByEmail(options)),
      createExternal: (options: CreateExternalPersonOptions) =>
        withServices(createExternalPerson(options)),
      resolve: (personId: string) => withServices(resolvePerson(personId)),
      merge: (options: MergePersonsOptions) => withServices(mergePersons(options)),
      suggestMerges: (personId: string) => withServices(suggestMerges(personId)),
    };
  }),
}) {}
