import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option, Order } from "effect";
import { passportBearer } from "./bearer";
import { passportAvatar } from "./people";
import { seedPassportCircle, seedPassportPerson } from "./testFixtures";

const JOINED_AT = new Date("2025-11-03T09:00:00.000Z");
const JANUARY = new Date("2026-01-12T09:00:00.000Z");
const MARCH = new Date("2026-03-02T09:00:00.000Z");
const MAY = new Date("2026-05-04T09:00:00.000Z");

describe("passport bearer", () => {
  it.effect(
    "reads the bearer and the circles they can read, joined oldest first",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const bearer = yield* seedPassportPerson({
          name: "Bea Bearer",
          firstName: " Bea ",
          image: "userProfiles/bea.png",
          joinedAt: JOINED_AT,
        });
        const peer = yield* seedPassportPerson({ name: "Pia Peer" });
        const later = yield* seedPassportCircle([{ memberId: bearer.memberId, joinedAt: MARCH }]);
        const earlier = yield* seedPassportCircle([
          { memberId: bearer.memberId, joinedAt: JANUARY },
          { memberId: peer.memberId, joinedAt: MAY },
        ]);

        yield* seedPassportCircle([{ memberId: bearer.memberId, joinedAt: MAY, disabled: true }]);
        yield* seedPassportCircle([{ memberId: peer.memberId, joinedAt: MAY }]);

        const organization = yield* db.organization.findUniqueOrThrow({
          where: { id: REINTERSECT_ORG_ID },
          select: { name: true, logo: true, imageTransformedAt: true },
        });
        const record = Option.getOrThrow(yield* passportBearer(bearer));

        expect(record.bearer).toStrictEqual({
          memberId: bearer.memberId,
          name: "Bea Bearer",
          firstName: "Bea",
          avatar: { image: "userProfiles/bea.png", imageTransformedAt: null },
          joinedAt: JOINED_AT.getTime(),
          workspace: {
            name: organization.name,
            logo: passportAvatar({
              image: organization.logo,
              imageTransformedAt: organization.imageTransformedAt,
            }),
          },
        });
        expect(Array.sort(record.circleIds, Order.string)).toStrictEqual(
          Array.sort([later, earlier], Order.string),
        );
        expect(record.circleJoinedAt).toStrictEqual([JANUARY.getTime(), MARCH.getTime()]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "takes the first word of the display name when there is no first name",
    Effect.fn(
      function* () {
        const bearer = yield* seedPassportPerson({ name: "Cy Okafor" });

        const record = Option.getOrThrow(yield* passportBearer(bearer));

        expect(record.bearer.firstName).toBe("Cy");
        expect(record.bearer.avatar).toBeNull();
        expect(record.circleIds).toStrictEqual([]);
        expect(record.circleJoinedAt).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "has no bearer once the member is deactivated",
    Effect.fn(
      function* () {
        const bearer = yield* seedPassportPerson({ name: "Dee Gone", deactivated: true });

        expect(Option.isNone(yield* passportBearer(bearer))).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
