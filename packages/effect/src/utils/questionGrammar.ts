import nlp from "compromise";
import { Array, HashSet, Option, pipe } from "effect";
import {
  MINIMUM_REPLY_WORDS,
  QUESTION_OPENER_PHRASES,
  QUESTION_TEXT_MAX_CHARS,
  replyQuestionParts,
} from "./questionText";

const MINIMUM_SENTENCE_WORDS = 3;

const TAG_COPULA = "Copula";

const TAG_DETERMINER = "Determiner";

const TAG_EXPRESSION = "Expression";

const TAG_GERUND = "Gerund";

const TAG_IMPERATIVE = "Imperative";

const TAG_NOUN = "Noun";

const TAG_PRONOUN = "Pronoun";

const TAG_QUESTION_WORD = "QuestionWord";

const TAG_THERE = "There";

const TAG_VERB = "Verb";

const SUBJECT_TAGS = [TAG_NOUN, TAG_PRONOUN, TAG_DETERMINER, TAG_THERE];

const INVERSION_OPENERS = HashSet.make(
  "am",
  "are",
  "can",
  "could",
  "did",
  "do",
  "does",
  "had",
  "has",
  "have",
  "is",
  "may",
  "might",
  "must",
  "should",
  "was",
  "were",
  "will",
  "would",
);

const INDEFINITE_ARTICLES = HashSet.make("a", "an");

interface GrammarTerm {
  readonly normal?: string;
  readonly tags?: ReadonlyArray<string>;
}

interface GrammarSentence {
  readonly terms?: ReadonlyArray<GrammarTerm>;
}

const parse = (body: string): ReadonlyArray<GrammarSentence> =>
  nlp(body).json({ terms: { normal: true, tags: true } });

const tagged = (term: GrammarTerm, tag: string) => Array.contains(term.tags ?? [], tag);

const normalOf = (term: GrammarTerm) => term.normal ?? "";

const isVerb = (term: GrammarTerm) => tagged(term, TAG_VERB);

const isSubject = (term: GrammarTerm) => Array.some(SUBJECT_TAGS, (tag) => tagged(term, tag));

const countWords = (terms: ReadonlyArray<GrammarTerm>) =>
  Array.filter(terms, (term) => normalOf(term) !== "").length;

const subjectFollows = (opener: GrammarTerm, subject: GrammarTerm, verbFollows: boolean) => {
  const indefinite =
    tagged(opener, TAG_COPULA) && HashSet.has(INDEFINITE_ARTICLES, normalOf(subject));

  return indefinite || tagged(subject, TAG_GERUND) ? verbFollows : isSubject(subject);
};

const opensQuestion = (sentence: GrammarSentence) => {
  const terms = Array.dropWhile(sentence.terms ?? [], (term) => tagged(term, TAG_EXPRESSION));

  if (countWords(terms) < MINIMUM_SENTENCE_WORDS) return false;

  const [opener, second] = terms;
  const tail = Array.drop(terms, 2);
  const verbFollows = Array.some(tail, isVerb);

  if (tagged(opener, TAG_QUESTION_WORD)) return isVerb(second) || verbFollows;

  if (HashSet.has(INVERSION_OPENERS, normalOf(opener)) && isVerb(opener)) {
    return (
      subjectFollows(opener, second, verbFollows) &&
      (verbFollows || !tagged(opener, TAG_IMPERATIVE))
    );
  }

  return (
    HashSet.has(QUESTION_OPENER_PHRASES, `${normalOf(opener)} ${normalOf(second)}`) &&
    Array.some(tail, (term) => isVerb(term) || tagged(term, TAG_NOUN))
  );
};

const decide = (text: string) => {
  const trimmed = text.trim();

  if (trimmed.length === 0 || trimmed.length > QUESTION_TEXT_MAX_CHARS) return false;

  const { body } = replyQuestionParts(trimmed);
  const sentences = parse(body);
  const words = Array.reduce(
    sentences,
    0,
    (total, sentence) => total + countWords(sentence.terms ?? []),
  );

  if (words < MINIMUM_REPLY_WORDS) return false;
  if (body.includes("?")) return true;

  return Array.some(sentences, opensQuestion);
};

const memo: { text: string | null; decision: boolean } = { text: null, decision: false };

export const looksLikeQuestion = (text: string) => {
  if (text === memo.text) return memo.decision;

  memo.decision = decide(text);
  memo.text = text;

  return memo.decision;
};

export const questionText = (text: string) =>
  pipe(text.trim(), Option.liftPredicate(looksLikeQuestion));
