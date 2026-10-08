import type { ConnectComposerLock } from "./types";
import { m } from "@reintersect/copy/messages";

interface InternalReplyNoticeOptions {
  readonly internal: boolean;
  readonly lock: ConnectComposerLock | undefined;
  readonly agentAnswered: boolean;
  readonly workspace: string | undefined;
  readonly noun: string;
}

export const internalReplyNotice = ({
  internal,
  lock,
  agentAnswered,
  workspace,
  noun,
}: InternalReplyNoticeOptions) => {
  if (lock === "agent") return m.connect_composer_agent_locked();
  if (lock === "internal") return m.connect_composer_internal_locked();
  if (lock === "mention") return m.connect_composer_mention_locked();
  if (internal && agentAnswered) return m.connect_composer_agent_thread_internal({ noun });
  if (internal) return m.connect_composer_internal_description();
  if (workspace !== undefined && agentAnswered) {
    return m.connect_composer_agent_thread_shared({ noun, workspace });
  }
  if (workspace !== undefined) return m.connect_composer_notice({ workspace });

  return m.connect_composer_internal_toggle();
};
