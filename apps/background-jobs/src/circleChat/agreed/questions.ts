import type { AgreedJevAnswers, AgreedJevThresholds } from "#circleChat/agreed/types";
import { noul } from "@reintersect/effect/services";
import { Config, Effect } from "effect";

export const AGREED_JEV_QUESTIONS_VERSION = "2026-10-11.1";

export const AGREED_JEV_DEFAULT_MODEL = "jev-1.13.0";

export const AGREED_JEV_STATE_HEAD_MESSAGES = 20;

export const AGREED_JEV_STATE_TAIL_MESSAGES = 10;

export const AGREED_JEV_STATE_MESSAGE_MAX_CHARS = 500;

export const AGREED_MIN = 0;

export const PROPOSAL_MIN = 0.12;

export const PUSHBACK_MAX = 0.3;

const STATE_CONTEXT =
  "`proposal` is the message people may have agreed to, written by `proposal.author`; `proposal.in_reply_to` is the message it answers, if any. `after` lists every later message in order, and each `reply_to` names the message it answers (`proposal` or a position in `after`). `backing` names the positions in `after` and the people whose reactions look like agreement with `proposal`.";

export const AGREED_JEV_QUESTIONS = {
  agreed: noul(
    {
      question:
        "Did someone other than `proposal.author` agree to go ahead with what `proposal` puts forward?",
      context: STATE_CONTEXT,
    },
    {
      true: "Someone other than the author said yes to it, picked it, or backed it with an agreeing reply or reaction, and did not take that back",
      false:
        "Only the author backs it, or the replies and reactions only acknowledge, thank, praise or answer it without accepting what it puts forward",
    },
  ),
  proposal: noul(
    {
      question:
        "Does `proposal` put forward something for the group to do or decide, such as a plan, a choice between options, a date, an offer to take on a task or a next step, that the others could accept or turn down?",
      context: STATE_CONTEXT,
    },
    {
      true: "It proposes a plan, a choice, a date, an offer to own a task or a course of action",
      false:
        "It reports a fact or a status, shows work that is already finished, gives an opinion or a passing remark, asks a question, or answers someone else's question",
    },
  ),
  pushback: noul(
    {
      question:
        "After `proposal`, did anyone object to it or raise a concern about it that is still unresolved by the last message in `after`?",
      context: STATE_CONTEXT,
    },
    {
      true: "Someone disagrees, hesitates, names a problem or a blocker, or asks for a change, and nobody has resolved it",
      false: "Nobody objects, or every objection was answered and dropped",
    },
  ),
};

export const AGREED_JEV_THRESHOLDS: AgreedJevThresholds = {
  agreedMin: AGREED_MIN,
  proposalMin: PROPOSAL_MIN,
  pushbackMax: PUSHBACK_MAX,
};

export const acceptsAgreement = (answers: AgreedJevAnswers, thresholds: AgreedJevThresholds) =>
  answers.agreed >= thresholds.agreedMin &&
  answers.proposal >= thresholds.proposalMin &&
  answers.pushback <= thresholds.pushbackMax;

export const agreedJevModel = Config.string("AI_STRUCTURING_AGREED_JEV_MODEL").pipe(
  Config.withDefault(AGREED_JEV_DEFAULT_MODEL),
  Effect.orDie,
);
