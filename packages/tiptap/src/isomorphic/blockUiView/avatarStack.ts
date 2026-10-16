import { Array } from "effect";

export const AVATAR_STACK_VISIBLE_MAX = 5;

export const avatarStackView = <P>(people: ReadonlyArray<P>) =>
  people.length <= AVATAR_STACK_VISIBLE_MAX + 1
    ? { visible: people, hidden: Array.empty<P>() }
    : {
        visible: Array.take(people, AVATAR_STACK_VISIBLE_MAX),
        hidden: Array.drop(people, AVATAR_STACK_VISIBLE_MAX),
      };
