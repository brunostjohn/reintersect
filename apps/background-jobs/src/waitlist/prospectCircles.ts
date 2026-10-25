import type { CircleRequest, LinkProspectCircleRequest } from "./schemas";
import { PrismaService } from "@reintersect/database";
import { isPublicEmailDomain, normalizeEmailDomain } from "@reintersect/effect/workspaceAccess";
import { Effect, Option } from "effect";
import {
  InvalidEmailDomain,
  ProspectCircleConnected,
  ProspectCircleNotExternal,
  ProspectEmailTaken,
  PublicEmailDomain,
  WaitlistInvalidRequest,
  WaitlistNotFound,
} from "./errors";
import { homeOrganization, PROSPECT_CIRCLE_SELECT, toProspectCircle } from "./prospectCircleRows";

const findHomeCircle = Effect.fn("waitlist.findHomeCircle")(function* (slug: string) {
  const db = yield* PrismaService;

  const orgId = yield* homeOrganization;
  const circle = yield* db.team.findUnique({
    where: { slug_orgId: { slug, orgId } },
    select: { id: true, slug: true, external: true, connectPeer: { select: { id: true } } },
  });

  return yield* Option.match(Option.fromNullable(circle), {
    onNone: () =>
      new WaitlistNotFound({ message: `No circle /${slug} in the Reintersect workspace.` }),
    onSome: Effect.succeed,
  });
});

const loadProspectCircle = (teamId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.team.findUniqueOrThrow({ where: { id: teamId }, select: PROSPECT_CIRCLE_SELECT }),
  ).pipe(Effect.map(toProspectCircle));

const companyDomain = (input: string) =>
  normalizeEmailDomain(input).pipe(
    Effect.catchTag(
      "NoSuchElementException",
      () => new InvalidEmailDomain({ message: "Enter a domain like acme.com." }),
    ),
    Effect.filterOrFail(
      (domain) => !isPublicEmailDomain(domain),
      (domain) =>
        new PublicEmailDomain({
          message: `${domain} is a public email domain. Link the person's email instead.`,
        }),
    ),
  );

interface LinkProspectCircleOptions extends LinkProspectCircleRequest {
  readonly caller: string;
}

export const linkProspectCircle = Effect.fn("waitlist.linkProspectCircle")(function* ({
  circle: slug,
  email,
  domain: rawDomain,
  backfill,
  caller,
}: LinkProspectCircleOptions) {
  const db = yield* PrismaService;

  if (email === undefined && rawDomain === undefined) {
    return yield* new WaitlistInvalidRequest({ message: "Give an email, a domain or both." });
  }

  const domain = yield* Effect.transposeMapOption(Option.fromNullable(rawDomain), companyDomain);
  const circle = yield* findHomeCircle(slug);

  if (!circle.external) {
    return yield* new ProspectCircleNotExternal({
      message: `/${circle.slug} is an internal circle. Make it external first.`,
    });
  }
  if (circle.connectPeer !== null) {
    return yield* new ProspectCircleConnected({ message: `/${circle.slug} is already connected.` });
  }

  const taken = yield* Effect.transposeMapOption(Option.fromNullable(email), (address) =>
    db.prospectCircle.findFirst({
      where: { email: address, teamId: { not: circle.id } },
      select: { team: { select: { slug: true } } },
    }),
  ).pipe(Effect.map(Option.flatMap(Option.fromNullable)));

  if (Option.isSome(taken)) {
    return yield* new ProspectEmailTaken({
      message: `${email} is already linked to /${taken.value.team.slug}.`,
    });
  }

  const link = {
    email: email ?? null,
    domain: Option.getOrNull(domain),
    backfill,
    createdBy: caller,
  };

  yield* db.prospectCircle
    .upsert({
      where: { teamId: circle.id },
      create: { teamId: circle.id, ...link },
      update: link,
    })
    .pipe(
      Effect.catchTag(
        "PrismaUniqueConstraintError",
        () => new ProspectEmailTaken({ message: `${email} is already linked to another circle.` }),
      ),
    );

  return yield* loadProspectCircle(circle.id);
});

export const unlinkProspectCircle = Effect.fn("waitlist.unlinkProspectCircle")(function* ({
  circle: slug,
}: CircleRequest) {
  const db = yield* PrismaService;

  const circle = yield* findHomeCircle(slug);
  const { count } = yield* db.prospectCircle.deleteMany({ where: { teamId: circle.id } });

  if (count === 0) {
    return yield* new WaitlistNotFound({ message: `/${circle.slug} has no prospect link.` });
  }

  return yield* loadProspectCircle(circle.id);
});
