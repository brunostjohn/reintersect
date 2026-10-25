import {
  BadRequestError,
  CircleChatUnavailableError,
  GenericError,
  InvalidTiptapContentError,
  NotAllowedError,
  NotFoundError,
} from "@reintersect/effect/errors";
import { InvalidArgumentException, NotAllowedException } from "@reintersect/zero/effect/errors";
import { Cause, Match, ParseResult, Schema } from "effect";

export const STAGED_MESSAGE_NOT_FOUND =
  "No staged message of yours with that id is waiting to send";

export const stagedMessageFailure = (error: unknown) =>
  Match.value(error).pipe(
    Match.when(
      Cause.isNoSuchElementException,
      () => new NotFoundError({ message: STAGED_MESSAGE_NOT_FOUND }),
    ),
    Match.when(Schema.is(NotAllowedException), ({ message }) => new NotAllowedError({ message })),
    Match.when(
      Schema.is(CircleChatUnavailableError),
      ({ message }) => new NotAllowedError({ message }),
    ),
    Match.when(
      Schema.is(InvalidArgumentException),
      ({ message }) => new BadRequestError({ message }),
    ),
    Match.when(
      ParseResult.isParseError,
      () => new InvalidTiptapContentError({ message: "The message content is not valid" }),
    ),
    Match.orElse(() => new GenericError({ message: "The staged message could not be updated" })),
  );
