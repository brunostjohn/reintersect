import type { InviteSentencePart, JoinCircle, JoinInvite } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, pipe, String } from "effect";

export const INVITER_SLOT = "";

export const WORKSPACE_SLOT = "";

const SLOT_PATTERN = /([])/u;

export const inviteSentenceParts = (sentence: string) =>
  pipe(
    String.split(sentence, SLOT_PATTERN),
    Array.filter(String.isNonEmpty),
    Array.map((piece) =>
      Match.value(piece).pipe(
        Match.withReturnType<InviteSentencePart>(),
        Match.when(INVITER_SLOT, () => ({ kind: "inviter" })),
        Match.when(WORKSPACE_SLOT, () => ({ kind: "workspace" })),
        Match.orElse((text) => ({ kind: "text", text })),
      ),
    ),
  );

export const splitLeadWord = (name: string) =>
  Option.match(String.search(name, /\s/u), {
    onNone: () => ({ lead: name, rest: "" }),
    onSome: (index) => ({ lead: name.slice(0, index), rest: name.slice(index) }),
  });

export const joinCircleLabel = ({ circleName, circleEmoji }: JoinCircle) =>
  pipe(
    [circleEmoji ?? "", circleName],
    Array.map(String.trim),
    Array.filter(String.isNonEmpty),
    Array.join(" "),
  );

export const joinHeadline = (invite: JoinInvite) => {
  const slots = {
    inviter: INVITER_SLOT,
    workspace: WORKSPACE_SLOT,
    circle: joinCircleLabel(invite),
  };

  return invite.invitedBy
    ? m.connect_join_headline(slots)
    : m.connect_join_headline_no_inviter(slots);
};
