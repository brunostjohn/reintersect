export interface StoryPassageAnchorPayload {
  readonly blockId: string;
  readonly exact: string;
  readonly prefix: string;
  readonly suffix: string;
  readonly start: number;
}

export interface StoryBriefSentenceSource {
  readonly kind: "story" | "conversation" | "decision" | "call" | "agentChat";
  readonly id: string;
}

export interface StoryBriefSentence {
  readonly section: "direction" | "converging" | "waiting" | "next";
  readonly text: string;
  readonly storyIds: ReadonlyArray<string>;
  readonly sources: ReadonlyArray<StoryBriefSentenceSource>;
  readonly gates: ReadonlyArray<string>;
  readonly accessGates: ReadonlyArray<string>;
}

export type StoryBriefSentencesPayload = ReadonlyArray<StoryBriefSentence>;

export interface StoryCitationRef {
  readonly kind:
    | "message"
    | "reply"
    | "chatMessage"
    | "dmMessage"
    | "decision"
    | "call"
    | "agentMessage"
    | "conversation"
    | "codingSession";
  readonly id: string;
}

export type StoryCitationRefsPayload = ReadonlyArray<StoryCitationRef>;
