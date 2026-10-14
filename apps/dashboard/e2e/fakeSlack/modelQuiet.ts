import { Either, pipe, Schema } from "effect";
import { captures, FAKE_CONFIDENCE, type FakeAnswer } from "./modelText";

const FIRST_DECISION = /\nDecisions:\n\[(?<decisionId>[^\]]+)\]/;

export const reopensAnswer = (prompt: string): FakeAnswer =>
  pipe(
    captures(FIRST_DECISION, Schema.Struct({ decisionId: Schema.String }))(prompt),
    Either.fromOption(() => 'no decision id under "Decisions:"'),
    Either.map(({ decisionId }) => ({ relation: "unrelated", decisionId, evidence: "" })),
  );

export const sameTopicAnswer = (): FakeAnswer =>
  Either.right({ relation: "different", confidence: FAKE_CONFIDENCE });

export const answerableAnswer = (): FakeAnswer =>
  Either.right({ answerable: false, answer: "", citations: [] });

export const statusProposalAnswer = (): FakeAnswer => Either.right({ proposals: [] });

export const consolidateAnswer = (): FakeAnswer =>
  Either.right({ merges: [], splits: [], renames: [] });

export const memberMatchAnswer = (): FakeAnswer =>
  Either.right({ personId: null, confidence: "low" });
