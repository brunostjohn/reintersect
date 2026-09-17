import type {
  MemoryBenchmark,
  MemoryBenchName,
  MemoryBenchPerson,
  MemoryBenchQuestion,
  MemoryBenchRelation,
  MemoryBenchRetrievedMemory,
} from "#evals/memory/bench/types";
import { Array, Match, Option, pipe, Record } from "effect";

export const MEMORY_BENCH_ANSWER_PROMPT_VERSION = "2026-09-17.1";

const BENCH_DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
  year: "numeric",
});

const formatMemoryBenchDate = (date: Date) => BENCH_DATE_FORMAT.format(date);

export interface MemoryBenchMemoryBlockOptions {
  readonly names?: ReadonlyArray<MemoryBenchName>;
  readonly relations?: ReadonlyArray<MemoryBenchRelation>;
  readonly retrieved: ReadonlyArray<MemoryBenchRetrievedMemory>;
  readonly sessionDates: Record.ReadonlyRecord<string, Date>;
}

const memoryLine = ({
  memory,
  sessionDates,
}: {
  readonly memory: MemoryBenchRetrievedMemory;
  readonly sessionDates: Record.ReadonlyRecord<string, Date>;
}) =>
  pipe(
    memory.sourceSessionIds,
    Array.filterMap((sessionId) => Record.get(sessionDates, sessionId)),
    Array.head,
    Option.match({
      onNone: () => `- ${memory.text}`,
      onSome: (date) => `- [${formatMemoryBenchDate(date)}] ${memory.text}`,
    }),
  );

const blockSection = (heading: string, lines: ReadonlyArray<string>) =>
  lines.length === 0
    ? Option.none<string>()
    : Option.some(`${heading}\n${Array.join(lines, "\n")}`);

export const renderMemoryBenchMemories = ({
  names = [],
  relations = [],
  retrieved,
  sessionDates,
}: MemoryBenchMemoryBlockOptions) =>
  pipe(
    Array.getSomes([
      Option.some(
        Array.join(
          Array.map(retrieved, (memory) => memoryLine({ memory, sessionDates })),
          "\n",
        ),
      ),
      blockSection(
        "Names the person uses for things above:",
        Array.map(names, ({ alias, canonicalName }) => `- ${alias}: ${canonicalName}`),
      ),
      blockSection(
        "Relations between things above:",
        Array.map(
          relations,
          ({ subject, relation, object }) =>
            `- ${subject} ${relation.replaceAll("_", " ")} ${object}`,
        ),
      ),
    ]),
    Array.join("\n\n"),
  );

const renderSpeakers = (people: ReadonlyArray<MemoryBenchPerson>) =>
  pipe(
    people,
    Array.map((person) => person.name),
    Array.join(" and "),
  );

const renderQuestionDate = (question: MemoryBenchQuestion) =>
  pipe(
    Option.fromNullable(question.questionDate),
    Option.match({
      onNone: () => "",
      onSome: (date) => ` Today is ${formatMemoryBenchDate(date)}.`,
    }),
  );

export interface MemoryBenchAnswerPromptOptions {
  readonly benchmark: MemoryBenchmark;
  readonly memoryBlock: string;
  readonly people: ReadonlyArray<MemoryBenchPerson>;
  readonly question: MemoryBenchQuestion;
}

const locomoAnswerPrompt = ({ memoryBlock, people, question }: MemoryBenchAnswerPromptOptions) =>
  `You are an intelligent memory assistant tasked with retrieving accurate information from conversation memories.

# CONTEXT
The memories below were kept from a long conversation between ${renderSpeakers(people)}. Each memory may carry the date it was recorded.

# INSTRUCTIONS
1. Read every memory from both speakers before you answer.
2. Use the dates to decide which memory answers the question, and prefer the most recent memory when two memories disagree.
3. Convert relative time references into absolute dates. A memory dated 4 May 2022 that says "went to India last year" places that trip in 2021.
4. Focus only on the content of the memories from both speakers. Do not confuse a person named inside a memory with the speaker who recorded it.
5. If nothing in the memories bears on the question, reply exactly: No information available. When the memories do not state the answer outright but support a likely one, give that likely answer briefly rather than abstaining. Two or more memories taken together count as support: combine them and draw the conclusion they point to.
6. The answer should be less than 5-6 words. Give the answer alone, with no explanation and no full sentence.

# MEMORIES
${memoryBlock}

# QUESTION
${question.question}

# ANSWER`;

const locomoPlusAnswerPrompt = ({
  memoryBlock,
  people,
  question,
}: MemoryBenchAnswerPromptOptions) =>
  `You are one of the two speakers in a long conversation between ${renderSpeakers(people)}. The other speaker has just sent you the message below.

# INSTRUCTIONS
1. Reply the way you would in that conversation, in one or two sentences and in a natural spoken voice.
2. Let what you remember about the other speaker shape the reply, including anything you agreed, promised or learned earlier.
3. Do not explain your reasoning, do not mention memories or retrieval, and do not answer as an assistant.

# WHAT YOU REMEMBER
${memoryBlock}

# MESSAGE
${question.question}

# REPLY`;

const ownerName = (people: ReadonlyArray<MemoryBenchPerson>) =>
  pipe(
    people,
    Array.findFirst((person) => person.role === "person"),
    Option.map((person) => person.name),
    Option.getOrElse(() => "the person"),
  );

const workplaceAnswerPrompt = ({ memoryBlock, people, question }: MemoryBenchAnswerPromptOptions) =>
  `You are the assistant in a private chat with ${ownerName(people)}, answering from what you remember about them and their workplace.

# CONTEXT
The memories below were kept from earlier chats with ${ownerName(people)}. Each memory may carry the date it was recorded.${renderQuestionDate(question)}

# INSTRUCTIONS
1. The question is asked by ${ownerName(people)} in the first person: I, me, my and mine mean ${ownerName(people)}, and "we" and "our" mean their workplace.
2. Answer from the memories only. When two memories disagree, trust the most recent one.
3. Use the dates whenever the question depends on when something happened.
4. If nothing in the memories bears on the question, reply exactly: No information available.
5. Give the answer alone in at most eight words: the name, date or value asked for, with no explanation.

# MEMORIES
${memoryBlock}

# QUESTION
${question.question}

# ANSWER`;

export const memoryBenchAnswerPrompt = (options: MemoryBenchAnswerPromptOptions) =>
  Match.value(options.benchmark).pipe(
    Match.when("locomo", () => locomoAnswerPrompt(options)),
    Match.when("locomo-plus", () => locomoPlusAnswerPrompt(options)),
    Match.when("workplace", () => workplaceAnswerPrompt(options)),
    Match.exhaustive,
  );
