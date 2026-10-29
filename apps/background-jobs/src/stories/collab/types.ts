import type { StoryReadRequest, StoryWriteRequest } from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";

export interface StoryCollabWriteOptions {
  readonly storyId: string;
  readonly request: StoryWriteRequest;
}

export interface StoryCollabReadOptions {
  readonly storyId: string;
  readonly request: StoryReadRequest;
}

export interface StoryCollabRecordedWrite extends StoryCollabWriteOptions {
  readonly _tag: "write";
}

export interface StoryCollabRecordedRead extends StoryCollabReadOptions {
  readonly _tag: "read";
}

export type StoryCollabRecordedRequest = StoryCollabRecordedWrite | StoryCollabRecordedRead;

export interface StoryCollabMemorySeed {
  readonly storyId: string;
  readonly doc: StoryNodeJson;
}
