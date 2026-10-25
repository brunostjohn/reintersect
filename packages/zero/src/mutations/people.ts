import type { SessionCtx } from "#helpers/index";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  Cuid2Schema,
  emailDomainOf,
  NewPersonSchema,
  normalizePersonName,
  PERSON_MERGE_HOPS_MAX,
  PersonNameSchema,
} from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { isMemberFull } from "#helpers/index";
import { workspacePerson } from "#queries/persons";

export const NewPersonArgsSchema = Schema.Struct({ id: Cuid2Schema, ...NewPersonSchema.fields });
export type NewPersonArgs = typeof NewPersonArgsSchema.Type;

export const PersonChoiceSchema = Schema.Union(
  Schema.Struct({ personId: Schema.String }),
  Schema.Struct({ newPerson: NewPersonArgsSchema }),
);
export type PersonChoice = typeof PersonChoiceSchema.Type;

export const CreateExternalPersonArgsSchema = NewPersonArgsSchema;

export const RenamePersonArgsSchema = Schema.Struct({
  personId: Schema.String,
  name: PersonNameSchema,
});

export const MergePersonsArgsSchema = Schema.Struct({
  sourceId: Schema.String,
  targetId: Schema.String,
});

export const DismissPersonMergeArgsSchema = Schema.Struct({ id: Schema.String });

export const ForgetVoiceArgsSchema = Schema.Struct({ personId: Schema.String });

export const requireActiveMember = Effect.fn("people.requireActiveMember")(function* (
  ctx: SessionCtx,
) {
  const tx = yield* TransactionService;

  yield* tx.run(isMemberFull(ctx)(builder.member).one()).pipe(Effect.andThen(Option.fromNullable));
});

const findWorkspacePerson = Effect.fn("people.findWorkspacePerson")(function* (
  ctx: SessionCtx,
  personId: string,
) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(workspacePerson(ctx)(builder.person.where("id", "=", personId)).one())
    .pipe(Effect.andThen(Option.fromNullable));
});

export const loadRootPerson = Effect.fn("people.loadRootPerson")(function* (
  ctx: SessionCtx,
  personId: string,
) {
  const start = yield* findWorkspacePerson(ctx, personId);
  const { person } = yield* Effect.iterate(
    { person: start, hops: 0 },
    {
      while: (state) => state.person.mergedIntoId !== null && state.hops < PERSON_MERGE_HOPS_MAX,
      body: (state) =>
        findWorkspacePerson(ctx, state.person.mergedIntoId ?? state.person.id).pipe(
          Effect.map((next) => ({ person: next, hops: state.hops + 1 })),
        ),
    },
  );

  if (person.mergedIntoId !== null) {
    return yield* new InvalidArgumentException({
      message: "That person was merged too many times to follow",
      argumentName: "personId",
    });
  }

  return person;
});

interface InsertNewPersonOptions {
  readonly ctx: SessionCtx;
  readonly person: NewPersonArgs;
}

export const insertOrFindNewPerson = Effect.fn("people.insertOrFindNewPerson")(function* ({
  ctx,
  person,
}: InsertNewPersonOptions) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const byEmail = yield* Option.match(Option.fromNullable(person.email), {
    onNone: () => Effect.succeed(undefined),
    onSome: (email) =>
      tx.run(
        builder.person.where("organizationId", "=", ctx.orgId).where("email", "=", email).one(),
      ),
  });

  if (byEmail !== undefined) {
    return { person: yield* loadRootPerson(ctx, byEmail.id), created: false };
  }

  const row = {
    id: person.id,
    organizationId: ctx.orgId,
    kind: "external" as const,
    memberId: null,
    name: person.name,
    normalizedName: normalizePersonName(person.name),
    email: person.email ?? null,
    domain:
      person.domain ??
      Option.getOrNull(Option.flatMap(Option.fromNullable(person.email), emailDomainOf)),
    mergedIntoId: null,
    createdById: ctx.memberId,
    createdAt: now,
    updatedAt: now,
  };

  yield* tx.mutate.person.insert(row);

  return { person: row, created: true };
});

interface ChoosePersonOptions {
  readonly ctx: SessionCtx;
  readonly choice: PersonChoice;
}

export const choosePerson = Effect.fn("people.choosePerson")(function* ({
  ctx,
  choice,
}: ChoosePersonOptions) {
  if ("personId" in choice) {
    return { person: yield* loadRootPerson(ctx, choice.personId), created: false };
  }

  return yield* insertOrFindNewPerson({ ctx, person: choice.newPerson });
});

const orientMerge = <Person extends { readonly kind: "member" | "external" }>(
  source: Person,
  target: Person,
) => (source.kind === "member" ? { source: target, target: source } : { source, target });

export const peopleClientMutators = {
  createExternal: defineEffectMutator(
    CreateExternalPersonArgsSchema,
    Effect.fn("people.createExternal.client")(function* ({ args, ctx }) {
      yield* requireActiveMember(ctx);

      const { person, created } = yield* insertOrFindNewPerson({ ctx, person: args });

      return { personId: person.id, created };
    }),
  ),
  rename: defineEffectMutator(
    RenamePersonArgsSchema,
    Effect.fn("people.rename.client")(function* ({ args: { personId, name }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* requireActiveMember(ctx);

      const person = yield* findWorkspacePerson(ctx, personId);

      if (person.kind !== "external") {
        return yield* new NotAllowedException({
          message: "A workspace member's name comes from their profile",
        });
      }

      const normalizedName = normalizePersonName(name);

      if (person.name === name && person.normalizedName === normalizedName) {
        return { changed: false };
      }

      yield* tx.mutate.person.update({ id: personId, name, normalizedName, updatedAt: now });

      return { changed: true };
    }),
  ),
  merge: defineEffectMutator(
    MergePersonsArgsSchema,
    Effect.fn("people.merge.client")(function* ({ args: { sourceId, targetId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* requireActiveMember(ctx);

      const source = yield* loadRootPerson(ctx, sourceId);
      const target = yield* loadRootPerson(ctx, targetId);
      const picked = orientMerge(source, target);

      if (picked.source.id === picked.target.id) {
        return yield* new InvalidArgumentException({
          message: "These are already the same person",
          argumentName: "targetId",
        });
      }

      if (picked.source.kind === "member") {
        return yield* new NotAllowedException({ message: "Two workspace members can't be merged" });
      }

      const suggestions = yield* tx.run(
        builder.personMergeSuggestion
          .where("organizationId", "=", ctx.orgId)
          .where(({ cmp, or }) =>
            or(cmp("personAId", "=", picked.source.id), cmp("personBId", "=", picked.source.id)),
          ),
      );
      const suggested = Array.findFirst(
        suggestions,
        ({ personAId, personBId }) =>
          personAId === picked.target.id || personBId === picked.target.id,
      );

      yield* tx.mutate.person.update({
        id: picked.source.id,
        mergedIntoId: picked.target.id,
        updatedAt: now,
      });
      yield* Effect.forEach(
        suggestions,
        ({ id }) => tx.mutate.personMergeSuggestion.delete({ id }),
        {
          discard: true,
        },
      );

      return {
        sourceId: picked.source.id,
        targetId: picked.target.id,
        reason: Option.match(suggested, {
          onNone: () => "manual" as const,
          onSome: ({ reason }) => reason,
        }),
      };
    }),
  ),
  dismissMerge: defineEffectMutator(
    DismissPersonMergeArgsSchema,
    Effect.fn("people.dismissMerge.client")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* requireActiveMember(ctx);

      const suggestion = yield* tx
        .run(
          builder.personMergeSuggestion
            .where("id", "=", id)
            .where("organizationId", "=", ctx.orgId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (suggestion.dismissedAt !== null) return;

      yield* tx.mutate.personMergeSuggestion.update({
        id,
        dismissedAt: now,
        dismissedById: ctx.memberId,
      });
    }),
  ),
  forgetVoice: defineEffectMutator(
    ForgetVoiceArgsSchema,
    Effect.fn("people.forgetVoice.client")(function* ({ args: { personId }, ctx }) {
      yield* requireActiveMember(ctx);

      const person = yield* loadRootPerson(ctx, personId);

      if (person.kind === "member" && person.memberId !== ctx.memberId) {
        return yield* new NotAllowedException({
          message: "Only a member can forget their own voice",
        });
      }

      const scope = person.memberId === ctx.memberId ? ("self" as const) : ("other" as const);

      return { personId: person.id, scope };
    }),
  ),
};
