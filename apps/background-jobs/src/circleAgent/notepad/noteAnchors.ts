import { Array, Effect, Either, Option } from "effect";
import { activeMember, anchorCircleAllowed, anchorPostAllowed } from "./noteRules";
import { CircleAgentNotepadTurn } from "./types";

const THIS_CONVERSATION = "this";

export const NO_CONVERSATION_MESSAGE =
  "This turn isn't answering in a conversation, so there's no this to point at. Pass a conversation id or leave conversation out.";

export const ANCHOR_POST_MESSAGE =
  "That conversation isn't in this circle or a public circle, so the note can't point at it. Leave conversation out or pass another id.";

export const ANCHOR_CIRCLE_MESSAGE =
  "That circle isn't this circle or a public circle, so the note can't point at it. Leave circleId out or pass another id.";

export const ANCHOR_MEMBER_MESSAGE =
  "That person isn't an active member of this workspace. Leave memberId out or pass another person's id.";

interface NoteAbout {
  readonly conversation?: string | undefined;
  readonly memberId?: string | undefined;
  readonly circleId?: string | undefined;
}

const presentId = (value: string | undefined) =>
  Option.filter(Option.fromNullable(value?.trim()), (id) => id !== "");

const conversationPost = (conversation: string | undefined, current: Option.Option<string>) =>
  Option.match(presentId(conversation), {
    onNone: () => Either.right(Option.none<string>()),
    onSome: (value) =>
      value === THIS_CONVERSATION
        ? Either.map(
            Either.fromOption(current, () => NO_CONVERSATION_MESSAGE),
            Option.some,
          )
        : Either.right(Option.some(value)),
  });

interface AnchorCheckOptions<E, R> {
  readonly id: Option.Option<string>;
  readonly allowed: (id: string) => Effect.Effect<boolean, E, R>;
  readonly message: string;
}

const anchorRefusal = <E, R>({ id, allowed, message }: AnchorCheckOptions<E, R>) =>
  Option.match(id, {
    onNone: () => Effect.succeed(Option.none<string>()),
    onSome: (value) => Effect.map(allowed(value), (ok) => Option.liftPredicate(message, () => !ok)),
  });

export const resolveNoteAnchors = Effect.fn("circleAgent.notepad.resolveNoteAnchors")(function* (
  about: NoteAbout,
) {
  const turn = yield* CircleAgentNotepadTurn;

  const post = conversationPost(about.conversation, turn.postId);

  if (Either.isLeft(post)) return Either.left(post.left);

  const circle = presentId(about.circleId);
  const member = presentId(about.memberId);
  const refusals = yield* Effect.all([
    anchorRefusal({ id: post.right, allowed: anchorPostAllowed, message: ANCHOR_POST_MESSAGE }),
    anchorRefusal({ id: circle, allowed: anchorCircleAllowed, message: ANCHOR_CIRCLE_MESSAGE }),
    anchorRefusal({ id: member, allowed: activeMember, message: ANCHOR_MEMBER_MESSAGE }),
  ]);

  return Option.match(Array.head(Array.getSomes(refusals)), {
    onSome: (message) => Either.left(message),
    onNone: () =>
      Either.right({
        anchorPostId: Option.getOrNull(post.right),
        anchorTeamId: Option.getOrNull(circle),
        anchorMemberId: Option.getOrNull(member),
      }),
  });
});
