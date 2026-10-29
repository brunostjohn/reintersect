import { StoryScheduling } from "@reintersect/background-jobs/services/storyScheduling";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Layer } from "effect";
import { StoryCollabSchema } from "#collab/owner/schema";
import { StoryLease } from "#collab/ownership/lease";
import { ReplicaIdentity } from "#collab/ownership/replica";
import { ReplicaRpc } from "#collab/ownership/rpc";
import { StoryPassagesLive } from "#mutations/server/stories/passagesLive";
import { StorySchedulerLive } from "#mutations/server/stories/scheduler";

const StoryPassageReaderLive = Layer.mergeAll(
  ReplicaRpc.Default,
  ReplicaIdentity.Default,
  StoryLease.Default,
  StoryCollabSchema.Default,
).pipe(Layer.provide(RedisClientService.Default));

export const StoryMutationsLive = Layer.mergeAll(
  StorySchedulerLive.pipe(Layer.provide(StoryScheduling.Default)),
  StoryPassagesLive.pipe(Layer.provide(StoryPassageReaderLive)),
);
