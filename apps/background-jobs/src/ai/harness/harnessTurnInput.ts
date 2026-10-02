import type { ClientToolResult } from "#ai/clientTools/index";
import type { AgentUIMessage } from "#exports/ai/index";
import type { BuildHarnessPromptOptions } from "./harnessPrompt";
import { Array, Match, Option, pipe } from "effect";
import { renderQuestionAnswerPrompt } from "./harnessQuestions";

export const CONTINUE_PROMPT = "Continue from where you stopped.";

type AgentUIMessagePart = AgentUIMessage["parts"][number];

type AskedQuestionPart = Exclude<
  Extract<AgentUIMessagePart, { type: "tool-multiChoice" }>,
  { state: "input-streaming" }
>;

const isAskedQuestion =
  (toolCallId: string) =>
  (part: AgentUIMessagePart): part is AskedQuestionPart =>
    part.type === "tool-multiChoice" &&
    part.toolCallId === toolCallId &&
    part.state !== "input-streaming";

interface ClientToolPrefixOptions {
  readonly result: ClientToolResult;
  readonly uiMessages: ReadonlyArray<AgentUIMessage>;
}

const clientToolPrefix = ({ result, uiMessages }: ClientToolPrefixOptions) =>
  Match.value(result).pipe(
    Match.when({ toolName: "multiChoice" }, ({ toolCallId, output }) =>
      renderQuestionAnswerPrompt({
        questions: pipe(
          uiMessages,
          Array.flatMap(({ parts }) => parts),
          Array.findLast(isAskedQuestion(toolCallId)),
          Option.flatMapNullable(({ input }) => input?.questions),
          Option.getOrElse(() =>
            Array.map(output.answers, ({ question }) => ({ title: question, replies: [] })),
          ),
        ),
        output,
      }),
    ),
    Match.orElse(
      ({ toolName, output }) =>
        `The member answered your ${toolName} request: ${JSON.stringify(output)}`,
    ),
  );

export interface HarnessTurnLeadOptions {
  readonly clientToolResult?: ClientToolResult;
  readonly uiMessages: ReadonlyArray<AgentUIMessage>;
  readonly continuing: boolean;
}

export const harnessTurnLead = ({
  clientToolResult,
  uiMessages,
  continuing,
}: HarnessTurnLeadOptions) =>
  ({
    prefix: Option.getOrUndefined(
      Option.map(Option.fromNullable(clientToolResult), (result) =>
        clientToolPrefix({ result, uiMessages }),
      ),
    ),
    fallback: continuing ? CONTINUE_PROMPT : undefined,
  }) satisfies Pick<BuildHarnessPromptOptions, "prefix" | "fallback">;
