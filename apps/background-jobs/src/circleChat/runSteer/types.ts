import type { TeamKind } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { Record } from "effect";
import type { CircleAgentLiveRun } from "#circleAgent/contextTypes";
import { Data } from "effect";

export type RunSteerVia = "auto" | "asked";

export interface RunSteerCircle {
  readonly teamId: string;
  readonly slug: string;
  readonly name: string;
  readonly kind: TeamKind;
  readonly organizationId: string;
}

export interface RunSteerTarget extends CircleAgentLiveRun {
  readonly postId: string;
  readonly conversationTitle: string;
  readonly circle: RunSteerCircle;
  readonly startedAt: Date;
  readonly startMessageIds: ReadonlyArray<string>;
}

export interface RunSteerMessage {
  readonly id: string;
  readonly postId: string;
  readonly repliesToId: string | null;
  readonly authorMemberId: string;
  readonly authorUserId: string;
  readonly authorName: string;
  readonly native: boolean;
  readonly text: string;
  readonly content: JSONContent;
  readonly createdAt: Date;
}

export interface RunSteerAnswers {
  readonly steers: number;
  readonly aside: number;
}

export type RunSteerCheck = Data.TaggedEnum<{
  Answered: {
    readonly message: RunSteerMessage;
    readonly answers: RunSteerAnswers;
    readonly model: string;
  };
  Failed: { readonly message: RunSteerMessage; readonly reason: string };
}>;

export const RunSteerCheck = Data.taggedEnum<RunSteerCheck>();

export type RunSteerForward = Data.TaggedEnum<{
  Forwarded: { readonly queueRowId: string; readonly fromOwner: boolean };
  Ended: Record.ReadonlyRecord<never, never>;
  Unsupported: Record.ReadonlyRecord<never, never>;
}>;

export const RunSteerForward = Data.taggedEnum<RunSteerForward>();
