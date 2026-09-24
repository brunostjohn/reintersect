import { looksLikeQuestion as looksLikeQuestionRule } from "@reintersect/effect/clientUtils";

type QuestionPredicate = (text: string) => boolean;

let grammar = $state<QuestionPredicate | null>(null);

let pending: Promise<void> | null = null;

export const loadQuestionGate = () => {
  pending ??= import("@reintersect/effect/questionGrammar")
    .then((module) => {
      grammar = module.looksLikeQuestion;
    })
    .catch(() => {
      pending = null;
    });

  return pending;
};

export const questionGateReady = () => grammar !== null;

export const looksLikeQuestion = (text: string) => (grammar ?? looksLikeQuestionRule)(text);
