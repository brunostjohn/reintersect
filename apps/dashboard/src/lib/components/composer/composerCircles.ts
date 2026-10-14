import type { ComposerConnectedCircle, ComposerMembership } from "./types";
import { isChatCapableCircle } from "@reintersect/database/circleChat";
import { Array, Option } from "effect";
import { isCircleChatSurface } from "$lib/components/circleChat/shell/circleViews";

interface ComposerCircleChoicesOptions<TMembership extends ComposerMembership> {
  readonly circles: ReadonlyArray<TMembership>;
  readonly connected: ReadonlyArray<ComposerConnectedCircle>;
  readonly chatFlag: boolean | undefined;
}

export const composerCircleChoices = <TMembership extends ComposerMembership>({
  circles,
  connected,
  chatFlag,
}: ComposerCircleChoicesOptions<TMembership>) => {
  const chatCircleIds = Array.filterMap(circles, ({ team }) =>
    Option.fromNullable(team).pipe(
      Option.filter(({ id, kind }) =>
        isCircleChatSurface({
          flag: chatFlag,
          kind,
          chatCapable: isChatCapableCircle(
            Option.getOrElse(
              Array.findFirst(connected, (circle) => circle.id === id),
              () => ({}),
            ),
          ),
        }),
      ),
      Option.map(({ id }) => id),
    ),
  );

  return {
    circles: Array.filter(circles, ({ team }) => !(team && Array.contains(chatCircleIds, team.id))),
    chatCircleIds,
  };
};

interface ComposerCircleIdOptions {
  readonly requestedId: string | null;
  readonly circles: ReadonlyArray<ComposerMembership>;
  readonly chatCircleIds: ReadonlyArray<string>;
}

export const composerCircleId = ({
  requestedId,
  circles,
  chatCircleIds,
}: ComposerCircleIdOptions) =>
  requestedId !== null && Array.contains(chatCircleIds, requestedId)
    ? Option.getOrNull(Array.findFirst(circles, ({ team }) => Option.fromNullable(team?.id)))
    : requestedId;

interface ConversationsCircleIdOptions {
  readonly circleId: string | null;
  readonly circles: ReadonlyArray<ComposerMembership>;
  readonly chatFlag: boolean | undefined;
}

export const conversationsCircleId = ({
  circleId,
  circles,
  chatFlag,
}: ConversationsCircleIdOptions) =>
  chatFlag !== undefined && Array.some(circles, ({ team }) => team?.id === circleId)
    ? circleId
    : null;
