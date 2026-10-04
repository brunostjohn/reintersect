import type {
  ConnectComposerLock,
  ConnectComposerReach,
  ConnectInternalChoice,
  ConnectThreadAnswer,
} from "./types";
import { Array, Match, Option } from "effect";

const UNSHARED_ROOT_AUTHOR_KINDS: ReadonlyArray<string> = ["app", "imported", "agent"];

interface ComposerAuthor {
  readonly kind: string;
}

interface ComposerAuthored {
  readonly author?: ComposerAuthor | null | undefined;
}

interface ComposerTarget extends ComposerAuthored {
  readonly internal: boolean;
}

interface ComposerThread {
  readonly id: string;
  readonly replies: ReadonlyArray<ComposerAuthored>;
}

interface ConnectComposerReachOptions {
  readonly live: boolean;
  readonly root: ComposerAuthored;
  readonly target?: ComposerTarget | undefined;
}

interface ConnectComposerLiveOptions {
  readonly external: boolean;
  readonly complete: boolean;
  readonly live: boolean | undefined;
}

interface ConnectComposerLockOptions {
  readonly reach: ConnectComposerReach;
  readonly mentionsAgent: boolean;
}

interface ConnectComposerInternalOptions {
  readonly reach: ConnectComposerReach;
  readonly targetId: string | null;
  readonly answer: ConnectThreadAnswer | undefined;
  readonly choice: ConnectInternalChoice | undefined;
  readonly resolveOnSend: boolean;
}

const isUnsharedRoot = (author: ComposerAuthor | null | undefined) =>
  author != null && Array.contains(UNSHARED_ROOT_AUTHOR_KINDS, author.kind);

export const connectComposerLive = ({ external, complete, live }: ConnectComposerLiveOptions) =>
  live === true || (external && !complete);

export const connectComposerReach = (options: ConnectComposerReachOptions) =>
  Match.value(options).pipe(
    Match.when(
      ({ live, root }) => !live || isUnsharedRoot(root.author),
      (): ConnectComposerReach => "local",
    ),
    Match.when(
      ({ target }) => target?.internal === true,
      (): ConnectComposerReach => "internal",
    ),
    Match.when(
      ({ target }) => target?.author?.kind === "agent",
      (): ConnectComposerReach => "agent",
    ),
    Match.orElse((): ConnectComposerReach => "shared"),
  );

export const connectComposerLock = ({ reach, mentionsAgent }: ConnectComposerLockOptions) =>
  Match.value(reach).pipe(
    Match.whenOr("internal", "agent", (lock): ConnectComposerLock | undefined => lock),
    Match.when("shared", (): ConnectComposerLock | undefined =>
      mentionsAgent ? "mention" : undefined,
    ),
    Match.orElse(() => undefined),
  );

export const connectThreadAnswer = ({ id, replies }: ComposerThread): ConnectThreadAnswer => ({
  targetId: id,
  agentAnswered: Array.some(replies, ({ author }) => author?.kind === "agent"),
});

export const connectComposerInternal = ({
  reach,
  targetId,
  answer,
  choice,
  resolveOnSend,
}: ConnectComposerInternalOptions) => {
  const agentAnswered = reach === "shared" && answer?.targetId === targetId && answer.agentAnswered;
  const chosen = Option.fromNullable(choice).pipe(
    Option.filter((made) => made.internal || made.targetId === targetId),
    Option.map((made) => made.internal),
  );

  return {
    agentAnswered,
    chosen: Option.getOrUndefined(chosen),
    internal: Option.getOrElse(chosen, () => agentAnswered && !resolveOnSend),
  };
};
