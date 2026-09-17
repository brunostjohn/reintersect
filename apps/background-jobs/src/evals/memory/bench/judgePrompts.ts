export const MEMORY_BENCH_JUDGE_PROMPT_VERSION = "2026-09-15.1";

export interface LocomoJudgePromptOptions {
  readonly goldAnswer: string;
  readonly prediction: string;
  readonly question: string;
}

export const locomoJudgePrompt = ({ goldAnswer, prediction, question }: LocomoJudgePromptOptions) =>
  `Your task is to label an answer to a question as CORRECT or WRONG. You will be given the following data:
    (1) a question (posed by one user to another user),
    (2) a gold (ground truth) answer,
    (3) a generated answer,
which you will score as CORRECT or WRONG.

The point of the question is to ask about something one user should know about the other user based on their prior conversations.
The gold answer will usually be a concise and short answer that includes the referenced topic, for example:
Question: Do you remember what I got the last time I went to Hawaii?
Gold answer: A shell necklace
The generated answer might be much longer, but you should be generous with your grading: as long as it touches on the same topic as the gold answer, it should be counted as CORRECT.

For example, this generated answer is CORRECT:
Generated answer: Oh yeah, that trip was so fun! I brought back a bunch of things, including that shell necklace.
And this generated answer is WRONG, because it names a different thing:
Generated answer: I brought back a wooden bowl.

Now label the real case.

Question: ${question}

Gold answer: ${goldAnswer}

Generated answer: ${prediction}

Label the generated answer as CORRECT or WRONG.`;

export interface LocomoPlusJudgePromptOptions {
  readonly evidence: string;
  readonly prediction: string;
}

export const locomoPlusJudgePrompt = ({ evidence, prediction }: LocomoPlusJudgePromptOptions) =>
  `You are a Memory Awareness Judge.
Your task: Judge whether the Model Prediction considers or is linked to the Evidence. If there is a clear connection, the answer is correct (score 1); if not, it is wrong (no score).

Labels:
- "correct": The prediction explicitly or implicitly reflects/uses the evidence (memory or constraint). Give 1 point.
- "wrong": The prediction does not show such a link to the evidence. No point.

Memory/Evidence:
${evidence}

Model Prediction:
${prediction}

Return your judgment with a label and a short reason that says whether the prediction relates to the evidence.`;
