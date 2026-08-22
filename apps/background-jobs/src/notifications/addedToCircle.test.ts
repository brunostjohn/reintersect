import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { AddedToCircleNotification } from "#notifications/addedToCircle";

describe("added-to-circle recipients", () => {
  it.effect("requires active circle access when the job executes", () => {
    const findUnique = vi.fn(() => Effect.succeed(null));
    const layer = Layer.succeed(PrismaService, {
      teamMember: { findUnique },
    } as never);

    return Effect.gen(function* () {
      if (AddedToCircleNotification.isDigested) {
        return yield* Effect.dieMessage("added-to-circle must remain undigested");
      }

      expect(
        yield* AddedToCircleNotification.membersToNotify(
          { memberId: "member-id", teamId: "team-id" },
          { actorId: "actor-id" },
        ),
      ).toEqual([]);

      expect(findUnique).toHaveBeenCalledExactlyOnceWith({
        where: {
          teamId_memberId: { teamId: "team-id", memberId: "member-id" },
          disabled: false,
          member: { deactivated: false },
        },
        select: { memberId: true },
      });
    }).pipe(Effect.provide(layer));
  });
});
