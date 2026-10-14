import type { QueryResultType } from "@reintersect/database/zero";
import { m } from "@reintersect/copy/messages";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { callsBlockCards } from "$lib/components/calls/block/blockCards";
import { usePostCallsState } from "$lib/components/calls/postCallsState.svelte";
import {
  ledgerLinkRow,
  strongestPerPost,
} from "$lib/components/teams/postView/resources/postLinkRows";
import { useZeroQuery } from "$lib/components/zero";
import { useMemoryExtrasFeature } from "$lib/hooks";
import { useAgentNoun } from "$lib/preferences";

type Post = NonNullable<QueryResultType<typeof queries.posts.thisPost>>;

const resourceCount = (post: Post) =>
  post.resources.length +
  strongestPerPost(
    [
      ...Array.flatMap(post.mentions, (link) =>
        ledgerLinkRow({ flow: "outgoing", link, post: link.toPost }),
      ),
      ...Array.flatMap(post.mentionedIn, (link) =>
        ledgerLinkRow({ flow: "incoming", link, post: link.fromPost }),
      ),
    ],
    post.id,
  ).length;

const summaryPart = (count: number, label: (count: number) => string) =>
  count > 0 ? Option.some(label(count)) : Option.none();

export class PaneSectionCounts {
  readonly #post: () => Post | undefined;
  readonly #live: () => boolean;
  readonly #extras;
  readonly #calls;
  readonly #agentNoun;
  readonly #runs;

  constructor(post: () => Post | undefined, live: () => boolean) {
    this.#post = post;
    this.#live = live;
    this.#extras = useMemoryExtrasFeature();
    this.#calls = usePostCallsState();
    this.#agentNoun = useAgentNoun();
    this.#runs = useZeroQuery(() => {
      const current = this.#post();

      return current === undefined || !this.#live()
        ? undefined
        : queries.ai.conversationsForPost({ postId: current.id, teamId: current.teamId });
    });
  }

  readonly #resources = $derived.by(() => {
    const post = this.#post();

    return post !== undefined && this.#extras.current ? resourceCount(post) : 0;
  });

  readonly #callCount = $derived.by(() => {
    const calls = this.#calls;

    if (calls === undefined || !calls.enabled) return 0;

    return callsBlockCards({ calls: calls.calls, mirrors: calls.mirrors, nowMs: calls.nowMs })
      .length;
  });

  readonly #parts = $derived.by(() =>
    Array.getSomes([
      summaryPart(this.#resources, (count) => m.circle_chat_pane_summary_resources({ count })),
      summaryPart(this.#runs.current?.length ?? 0, (count) =>
        m.circle_chat_pane_summary_runs({
          count,
          noun: this.#agentNoun.lower,
          nounPlural: this.#agentNoun.lowerPlural,
        }),
      ),
      summaryPart(this.#callCount, (count) => m.calls_count_chip({ count })),
    ]),
  );

  get parts() {
    return this.#parts;
  }
}
