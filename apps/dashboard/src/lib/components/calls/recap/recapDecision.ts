import type { RecapDecisionRecord, RecapDecisionRowModel } from "./types";
import { formatDecisionPermalinkHash } from "@reintersect/effect/schema";
import { Option } from "effect";

interface RecapDecisionRowOptions {
  readonly decision: RecapDecisionRecord | null;
  readonly endedAt: number | null;
  readonly pending: boolean;
  readonly conversationHref: string;
}

export const recapDecisionRow = ({
  decision,
  endedAt,
  pending,
  conversationHref,
}: RecapDecisionRowOptions) =>
  Option.match(Option.fromNullable(decision), {
    onNone: (): RecapDecisionRowModel => ({ state: "make", pending }),
    onSome: ({ id, titleText, createdAt }): RecapDecisionRowModel => {
      const link = {
        title: titleText,
        href: `${conversationHref}${formatDecisionPermalinkHash(id)}`,
      };

      return endedAt !== null && createdAt < endedAt
        ? { state: "update", pending, ...link }
        : { state: "open", ...link };
    },
  });
