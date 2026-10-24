import type { CircleStatusOption } from "./types.ts";
import { promptContextValue } from "#ai/prompts/index";
import { MAX_CIRCLE_WRITES } from "#circleAgent/writeLedger";
import { statusChoicesText } from "./choices.ts";

export const STATUS_LIMIT = MAX_CIRCLE_WRITES.status;

export const STATUS_LIMIT_MESSAGE = `You can change up to ${STATUS_LIMIT} conversation statuses per turn, and this turn already tried ${STATUS_LIMIT}, so nothing changed. Say so in your reply.`;

export const STATUS_NOT_FOUND_MESSAGE =
  "There's no conversation with that id in this circle that the person asking can see, so nothing changed. Say you couldn't find it and ask which conversation they mean.";

export const otherCircleMessage = (circleName: string) => {
  const circle = promptContextValue(circleName);

  return `That conversation lives in #${circle}, and you can only change conversations in this circle, so nothing changed. Reply that it lives in #${circle} and that they can ask you there to move it.`;
};

export const STATUS_NEEDS_DECISION_MESSAGE =
  "A conversation can be Decided only once it has a Decision, and this one has none, so nothing changed. Say so plainly.";

export const STATUS_READ_ONLY_MESSAGE =
  "This circle is read-only now, so nothing changed. Say so plainly.";

export const STATUS_UNAVAILABLE_MESSAGE =
  "Couldn't change that conversation's status right now, so nothing changed. Say plainly that changing it didn't work.";

export const STATUS_FAILED_MESSAGE =
  "The status couldn't be changed because of an internal error. Say plainly that changing it failed.";

interface UnknownStatusMessageOptions {
  readonly requested: string;
  readonly statuses: ReadonlyArray<CircleStatusOption>;
  readonly hasDecision: boolean;
}

export const unknownStatusMessage = ({
  requested,
  statuses,
  hasDecision,
}: UnknownStatusMessageOptions) =>
  `"${requested}" isn't a status in this circle, so nothing changed. Use one of these: ${statusChoicesText({ statuses, hasDecision })}.`;

export const STATUS_HERE_NOTE = "This conversation's status changed. Say so in one short sentence.";

export const STATUS_ELSEWHERE_NOTE =
  "That conversation's status changed. After your reply, this request and your reply may be filed into the first other conversation you changed, or stay here when they can't move, so don't say where the request went. Say in one short sentence which conversations changed.";

export const STATUS_STAYS_NOTE =
  "That conversation's status changed. This request stays in this conversation and your reply posts here, so don't say the request moved. Say in one short sentence which conversations changed.";
