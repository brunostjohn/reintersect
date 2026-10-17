import { describe, expect, it } from "@effect/vitest";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, HashMap, Option } from "effect";
import { passportMembers } from "./members";
import { seedPassportPerson } from "./testFixtures";

describe("passport members", () => {
  it.effect(
    "profiles the active members the graph links to",
    Effect.fn(
      function* () {
        const bearer = yield* seedPassportPerson({ name: "Bea Bearer" });
        const ada = yield* seedPassportPerson({ name: "Ada Lovelace", image: "avatars/ada.png" });
        const gone = yield* seedPassportPerson({ name: "Cy Gone", deactivated: true });
        const unlinked = yield* seedPassportPerson({ name: "Dee Elsewhere" });

        const members = yield* passportMembers({
          subject: bearer,
          memberIds: [bearer.memberId, ada.memberId, gone.memberId, "member_unknown"],
        });

        expect(HashMap.size(members)).toBe(2);
        expect(HashMap.get(members, ada.memberId)).toStrictEqual(
          Option.some({
            name: "Ada Lovelace",
            avatar: { image: "avatars/ada.png", imageTransformedAt: null },
          }),
        );
        expect(HashMap.get(members, bearer.memberId)).toStrictEqual(
          Option.some({ name: "Bea Bearer", avatar: null }),
        );
        expect(Option.isNone(HashMap.get(members, unlinked.memberId))).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
