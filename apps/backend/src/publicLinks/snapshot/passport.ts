import type { PublicLink } from "@reintersect/database/generatedClient";
import type { Passport, PassportAvatar } from "@reintersect/effect/types";
import { PrismaService } from "@reintersect/database";
import { PublicLinkNotShareableError } from "@reintersect/effect/errors";
import { scrubPassport } from "@reintersect/effect/publicLinks";
import { Array, Effect, Option, pipe } from "effect";
import { DbError } from "#errors/index";
import { passportFor } from "#passport/access";
import { withPassportInfrastructureErrors } from "#passport/errors";
import { hideInactivePassportPeople } from "#publicLinks/passportPeople";
import { absoluteCdnUrl, publicCdnPrefix } from "./viewContext";

const absoluteAvatar = (prefix: Option.Option<string>, avatar: PassportAvatar | null) =>
  pipe(
    Option.fromNullable(avatar),
    Option.flatMap(({ image, imageTransformedAt }) =>
      Option.map(absoluteCdnUrl(prefix, image), (url) => ({ image: url, imageTransformedAt })),
    ),
    Option.getOrNull,
  );

const withAbsoluteAvatars = (passport: Passport, prefix: Option.Option<string>) => ({
  ...passport,
  bearer: {
    ...passport.bearer,
    avatar: absoluteAvatar(prefix, passport.bearer.avatar),
    workspace: {
      ...passport.bearer.workspace,
      logo: absoluteAvatar(prefix, passport.bearer.workspace.logo),
    },
  },
  nodes: Array.map(passport.nodes, (node) => ({
    ...node,
    avatar: absoluteAvatar(prefix, node.avatar),
  })),
  chapters: {
    ...passport.chapters,
    people: pipe(
      Option.fromNullable(passport.chapters.people),
      Option.map(
        Array.map((person) => ({ ...person, avatar: absoluteAvatar(prefix, person.avatar) })),
      ),
      Option.getOrNull,
    ),
  },
});

const notShareable = () => new PublicLinkNotShareableError({ reason: "no_passport" });

export interface BuildPassportSnapshotOptions {
  readonly link: Pick<PublicLink, "organizationId" | "passportMemberId" | "includePeople">;
  readonly token: string;
}

export const buildPassportSnapshot = Effect.fn("publicLinks.snapshot.passport")(function* ({
  link,
  token,
}: BuildPassportSnapshotOptions) {
  const db = yield* PrismaService;

  const memberId = yield* Option.fromNullable(link.passportMemberId).pipe(
    Effect.orElseFail(notShareable),
  );
  const bearer = yield* db.member
    .findFirst({
      where: { id: memberId, organizationId: link.organizationId, deactivated: false },
      select: { userId: true, user: { select: { email: true } } },
    })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to load the passport bearer" })),
      Effect.flatMap(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () => Effect.fail(notShareable())),
    );
  const passport = yield* passportFor({
    org: { id: link.organizationId },
    member: { id: memberId },
    user: { id: bearer.userId, email: bearer.user.email },
  }).pipe(
    withPassportInfrastructureErrors,
    Effect.catchTag("PassportUnavailableError", () => Effect.fail(notShareable())),
  );
  const prefix = yield* publicCdnPrefix;
  const scrubbed = yield* hideInactivePassportPeople({
    passport: scrubPassport(passport, { showPeople: link.includePeople, salt: token }),
    showPeople: link.includePeople,
    organizationId: link.organizationId,
    salt: token,
  });

  yield* Effect.annotateCurrentSpan({
    "publicLink.passport.nodes": passport.nodes.length,
    "publicLink.passport.show_people": link.includePeople,
  });

  return {
    payload: { passport: withAbsoluteAvatars(scrubbed, prefix), showPeople: link.includePeople },
    nodeCount: passport.nodes.length,
  };
});
