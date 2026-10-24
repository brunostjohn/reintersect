import type { FakeAnswer } from "./modelText";
import { Array, Either, Option, Order, pipe } from "effect";
import { homeBriefAnswer } from "./modelBrief";
import { lineAnswer, settledAnswer, statusAnswer, titleAnswer } from "./modelCards";
import { assignAnswer } from "./modelPlacement";
import { promiseCheckAnswer } from "./modelPromiseCheck";
import { promiseLinesAnswer } from "./modelPromiseLines";
import { promiseAnswer } from "./modelPromises";
import {
  answerableAnswer,
  consolidateAnswer,
  memberMatchAnswer,
  reopensAnswer,
  sameTopicAnswer,
  statusProposalAnswer,
} from "./modelQuiet";
import { type ChatCompletionRequest, promptText, schemaKeys, schemaName } from "./modelRequest";

export const E2E_MODEL_PREFIX = "reintersect-e2e/";

interface FakeTask {
  readonly name: string;
  readonly keys: ReadonlyArray<string>;
  readonly routes: ReadonlyArray<string>;
  readonly answer: (prompt: string) => FakeAnswer;
}

export const FAKE_TASKS: ReadonlyArray<FakeTask> = [
  {
    name: "assign",
    keys: ["assignments", "newConversations"],
    routes: ["assign", "assign-tier2"],
    answer: assignAnswer,
  },
  { name: "title", keys: ["title"], routes: ["title"], answer: titleAnswer },
  { name: "line", keys: ["line", "show"], routes: ["line"], answer: lineAnswer },
  {
    name: "status",
    keys: ["statusId", "waitingOn", "waitingOnRoom", "evidenceMessageIds", "confidence"],
    routes: ["status"],
    answer: statusAnswer,
  },
  {
    name: "settled",
    keys: ["proposals"],
    routes: ["settled"],
    answer: settledAnswer,
  },
  {
    name: "promise",
    keys: ["promises", "withdrawals"],
    routes: ["promise"],
    answer: promiseAnswer,
  },
  {
    name: "promise_lines",
    keys: ["lines"],
    routes: [],
    answer: promiseLinesAnswer,
  },
  {
    name: "promise_check",
    keys: ["verdict", "evidenceMessageId", "text", "due", "kind", "confidence"],
    routes: ["promise_check"],
    answer: promiseCheckAnswer,
  },
  { name: "home_brief", keys: ["sentences"], routes: [], answer: homeBriefAnswer },
  {
    name: "reopens",
    keys: ["relation", "decisionId", "evidence"],
    routes: ["reopens"],
    answer: reopensAnswer,
  },
  {
    name: "same_topic",
    keys: ["relation", "confidence"],
    routes: ["same_topic"],
    answer: sameTopicAnswer,
  },
  {
    name: "answerable",
    keys: ["answerable", "answer", "citations"],
    routes: ["answerable"],
    answer: answerableAnswer,
  },
  {
    name: "status_proposal",
    keys: ["proposals"],
    routes: ["status_proposal"],
    answer: statusProposalAnswer,
  },
  {
    name: "consolidate",
    keys: ["merges", "splits", "renames"],
    routes: ["consolidate"],
    answer: consolidateAnswer,
  },
  {
    name: "import_member_match",
    keys: ["personId", "confidence"],
    routes: [],
    answer: memberMatchAnswer,
  },
];

const sameKeys = (left: ReadonlyArray<string>, right: ReadonlyArray<string>) =>
  Array.sort(left, Order.string).join(",") === Array.sort(right, Order.string).join(",");

const routedElsewhere = (request: ChatCompletionRequest, task: FakeTask) =>
  pipe(
    Option.liftPredicate(request.model, (model) => model.startsWith(E2E_MODEL_PREFIX)),
    Option.map((model) => model.slice(E2E_MODEL_PREFIX.length)),
    Option.filter((route) => !Array.contains(task.routes, route)),
  );

const recognised = (request: ChatCompletionRequest) => {
  const keys = schemaKeys(request);
  const sharing = Array.filter(FAKE_TASKS, (task) => sameKeys(task.keys, keys));

  return pipe(
    Array.findFirst(sharing, (task) => Option.isNone(routedElsewhere(request, task))),
    Option.orElse(() => Array.head(sharing)),
    Either.fromOption(
      () =>
        `The e2e model has no answer for model ${request.model}, schema name ${schemaName(request) ?? "none"}, schema keys [${keys.join(", ")}]`,
    ),
    Either.flatMap((task) =>
      Option.match(routedElsewhere(request, task), {
        onNone: () => Either.right(task),
        onSome: (route) =>
          Either.left(
            `The e2e model got the ${route} route with the answer schema of the ${task.name} task`,
          ),
      }),
    ),
  );
};

export const taskAnswer = (request: ChatCompletionRequest): FakeAnswer =>
  Either.flatMap(recognised(request), (task) =>
    Either.mapLeft(
      task.answer(promptText(request)),
      (reason) => `The e2e model recognised ${task.name} but could not read its prompt: ${reason}`,
    ),
  );
