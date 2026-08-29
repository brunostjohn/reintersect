import type { ExecuteSource } from "$lib/analytics/types";
import { getContext, setContext } from "svelte";

const POST_EXECUTE_STATE_CTX_KEY = "postExecuteState";

export interface PostExecuteOpenOptions {
  readonly source: ExecuteSource;
  readonly focusReplyId?: string;
}

export interface PostExecuteModel {
  readonly postId: string;
  readonly teamId: string;
  open: (options: PostExecuteOpenOptions) => void;
}

export const providePostExecuteState = (state: () => PostExecuteModel) =>
  setContext(POST_EXECUTE_STATE_CTX_KEY, {
    get postId() {
      return state().postId;
    },
    get teamId() {
      return state().teamId;
    },
    open: (options: PostExecuteOpenOptions) => state().open(options),
  });

export const usePostExecuteState = () => {
  const executeState = getContext<PostExecuteModel | undefined>(POST_EXECUTE_STATE_CTX_KEY);
  if (executeState === undefined) {
    throw new Error("Post execute state is only available within PostView");
  }
  return executeState;
};
