import type { ChatNotificationMode } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import {
  teamMemberReadState,
  teamMemberReadStateSelect,
  updateTeamMemberReadStateMany,
} from "@reintersect/database/turnState";
import { Array, Effect, Option } from "effect";
import { generateKeyBetween } from "jittered-fractional-indexing";
import { type TestCircle, TestRuntime } from "$e2e/fixtures/db";

interface SetCircleMembershipOptions {
  circle: Pick<TestCircle, "id">;
  memberId: string;
  chatNotificationMode?: ChatNotificationMode;
  chatReadEntryId?: string | null;
  joinedAt?: Date | null;
  lastVisitedAt?: Date | null;
  pinPosition?: string | null;
}

export const setCircleMembership = async ({
  circle,
  memberId,
  chatReadEntryId,
  ...membership
}: SetCircleMembershipOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const { id } = yield* db.teamMember.update({
      where: { teamId_memberId: { teamId: circle.id, memberId } },
      data: membership,
      select: { id: true },
    });

    yield* updateTeamMemberReadStateMany({ teamMemberIds: [id], data: { chatReadEntryId } }).pipe(
      Effect.when(() => chatReadEntryId !== undefined),
    );

    const row = yield* db.teamMember.findUniqueOrThrow({
      where: { id },
      select: {
        ...teamMemberReadStateSelect,
        id: true,
        chatNotificationMode: true,
        joinedAt: true,
        lastVisitedAt: true,
        pinPosition: true,
      },
    });

    return {
      id: row.id,
      chatNotificationMode: row.chatNotificationMode,
      chatReadEntryId: teamMemberReadState(row).chatReadEntryId,
      joinedAt: row.joinedAt,
      lastVisitedAt: row.lastVisitedAt,
      pinPosition: row.pinPosition,
    };
  }).pipe(TestRuntime.runPromise);

interface PinCirclesOptions {
  circles: ReadonlyArray<Pick<TestCircle, "id">>;
  memberId: string;
}

export const pinCircles = ({ circles, memberId }: PinCirclesOptions) => {
  const [, pinned] = Array.mapAccum(circles, Option.none<string>(), (previous, circle) => {
    const pinPosition = generateKeyBetween(Option.getOrNull(previous), null);

    return [Option.some(pinPosition), { circle, pinPosition }] as const;
  });

  return Promise.all(
    Array.map(pinned, ({ circle, pinPosition }) =>
      setCircleMembership({ circle, memberId, pinPosition }),
    ),
  );
};
