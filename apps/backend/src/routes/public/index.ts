import { Layer } from "effect";
import { ReintersectApiReadMiddlewareLive, ReintersectApiWriteMiddlewareLive } from "@/public/auth";
import { ReintersectCirclesApiLive } from "./circles";
import { ReintersectConversationsApiLive } from "./conversations";
import { ReintersectFilesApiLive } from "./files";
import { ReintersectIdentityApiLive } from "./identity";
import { ReintersectRepliesApiLive } from "./replies";

const ReintersectApiMiddlewareLive = Layer.mergeAll(
  ReintersectApiReadMiddlewareLive,
  ReintersectApiWriteMiddlewareLive,
);

export const ReintersectApiHandlersLive = Layer.mergeAll(
  ReintersectIdentityApiLive,
  ReintersectCirclesApiLive,
  ReintersectConversationsApiLive,
  ReintersectRepliesApiLive,
  ReintersectFilesApiLive,
).pipe(Layer.provideMerge(ReintersectApiMiddlewareLive));
