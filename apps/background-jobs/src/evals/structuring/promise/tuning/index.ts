import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_ACCEPTANCE } from "#evals/structuring/promise/tuning/acceptance";
import { TUNING_AGENT_QUOTE } from "#evals/structuring/promise/tuning/agentQuote";
import { TUNING_CALL_NOISE } from "#evals/structuring/promise/tuning/callNoise";
import { TUNING_CLOSING } from "#evals/structuring/promise/tuning/closing";
import { TUNING_GROUP_COUNTERPART } from "#evals/structuring/promise/tuning/groupCounterpart";
import { TUNING_INFORMAL } from "#evals/structuring/promise/tuning/informal";
import { TUNING_INTENTION } from "#evals/structuring/promise/tuning/intention";
import { TUNING_JOKE_IDIOM } from "#evals/structuring/promise/tuning/jokeIdiom";
import { TUNING_NOT_OWED } from "#evals/structuring/promise/tuning/notOwed";
import { TUNING_OFFER_CONDITIONAL } from "#evals/structuring/promise/tuning/offerConditional";
import { TUNING_PAST_STATUS } from "#evals/structuring/promise/tuning/pastStatus";
import { TUNING_PLAIN } from "#evals/structuring/promise/tuning/plain";
import { TUNING_QUESTION } from "#evals/structuring/promise/tuning/question";
import { TUNING_QUIET_CHANGE } from "#evals/structuring/promise/tuning/quietChange";
import { TUNING_RELATIVE_TIME } from "#evals/structuring/promise/tuning/relativeTime";
import { TUNING_RELEASE } from "#evals/structuring/promise/tuning/release";
import { TUNING_RENEGOTIATION } from "#evals/structuring/promise/tuning/renegotiation";
import { TUNING_STORED_CHANGE } from "#evals/structuring/promise/tuning/storedChange";
import { TUNING_STORED_UNCHANGED } from "#evals/structuring/promise/tuning/storedUnchanged";
import { TUNING_THIRD_PARTY } from "#evals/structuring/promise/tuning/thirdParty";
import { TUNING_UNNAMED } from "#evals/structuring/promise/tuning/unnamed";

export const TUNING_CASES: ReadonlyArray<PromiseCase> = [
  ...TUNING_PLAIN,
  ...TUNING_RELATIVE_TIME,
  ...TUNING_THIRD_PARTY,
  ...TUNING_OFFER_CONDITIONAL,
  ...TUNING_INTENTION,
  ...TUNING_PAST_STATUS,
  ...TUNING_QUESTION,
  ...TUNING_ACCEPTANCE,
  ...TUNING_RENEGOTIATION,
  ...TUNING_JOKE_IDIOM,
  ...TUNING_AGENT_QUOTE,
  ...TUNING_CALL_NOISE,
  ...TUNING_GROUP_COUNTERPART,
  ...TUNING_RELEASE,
  ...TUNING_STORED_CHANGE,
  ...TUNING_STORED_UNCHANGED,
  ...TUNING_QUIET_CHANGE,
  ...TUNING_INFORMAL,
  ...TUNING_NOT_OWED,
  ...TUNING_UNNAMED,
  ...TUNING_CLOSING,
];
