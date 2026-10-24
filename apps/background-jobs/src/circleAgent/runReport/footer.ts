import type { CircleAgentRunReport } from "./types";
import { Option } from "effect";
import { ReplyFooterEntry } from "#circleAgent/replyTypes";
import { runNeedsPeople } from "./types";

export const runAttentionFooter = (run: Option.Option<CircleAgentRunReport>) =>
  Option.match(
    Option.filter(run, ({ outcome }) => runNeedsPeople(outcome)),
    {
      onNone: () => [],
      onSome: ({ starter }): ReadonlyArray<ReplyFooterEntry> => [
        ReplyFooterEntry.attention({ member: { id: starter.memberId, name: starter.name } }),
      ],
    },
  );
