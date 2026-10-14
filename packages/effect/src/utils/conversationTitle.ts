import type { ActorIdentityKind } from "#utils/actorIdentity";
import { Option, pipe, String } from "effect";

interface ConversationTitleParts {
  readonly written: string | null | undefined;
  readonly machine: string | null | undefined;
}

const titlePart = (value: string | null | undefined) =>
  pipe(Option.fromNullable(value), Option.map(String.trim), Option.filter(String.isNonEmpty));

export const conversationTitleText = ({ written, machine }: ConversationTitleParts) =>
  Option.orElse(titlePart(written), () => titlePart(machine));

export const conversationHasByline = (authorKind: ActorIdentityKind | null | undefined) =>
  authorKind !== "agent";
