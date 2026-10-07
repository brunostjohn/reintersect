import type { ConnectChatProvider } from "@reintersect/effect/schema/connect";
import type { ViewerGateOutcome, ViewGate } from "./types";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

const providerCopy = Match.type<ConnectChatProvider>().pipe(
  Match.when("slack", () => ({
    body: m.connect_viewer_gate_body_slack(),
    signIn: m.connect_viewer_gate_sign_in_slack(),
    notMember: m.connect_viewer_gate_not_member_body_slack(),
    failed: m.connect_viewer_gate_failed_body_slack(),
  })),
  Match.when("discord", () => ({
    body: m.connect_viewer_gate_body_discord(),
    signIn: m.connect_viewer_gate_sign_in_discord(),
    notMember: m.connect_viewer_gate_not_member_body_discord(),
    failed: m.connect_viewer_gate_failed_body_discord(),
  })),
  Match.exhaustive,
);

export interface ViewerGateCopyOptions {
  readonly gate: ViewGate;
  readonly outcome: ViewerGateOutcome;
}

export const viewerGateState = ({ gate, outcome }: ViewerGateCopyOptions) =>
  gate.state === "rotated" ? gate.state : outcome.kind;

export const viewerGateCopy = ({ gate, outcome }: ViewerGateCopyOptions) => {
  const copy = providerCopy(gate.provider);

  if (gate.state === "rotated") {
    return {
      title: m.connect_viewer_invalid(),
      body: m.connect_viewer_invalid_hint(),
      action: null,
    };
  }

  return Match.value(outcome).pipe(
    Match.discriminatorsExhaustive("kind")({
      signIn: () => ({
        title: m.connect_viewer_gate_title({ host: gate.hostWorkspaceName }),
        body: copy.body,
        action: copy.signIn,
      }),
      notMember: ({ displayName }) => ({
        title:
          displayName === null
            ? m.connect_viewer_gate_not_member_title_unnamed()
            : m.connect_viewer_gate_not_member_title({ name: displayName }),
        body: copy.notMember,
        action: m.connect_viewer_gate_use_another_account(),
      }),
      pending: () => ({
        title: m.connect_viewer_gate_pending_title(),
        body: m.connect_viewer_gate_pending_body(),
        action: m.common_actions_try_again(),
      }),
      failed: () => ({
        title: m.connect_viewer_gate_failed_title(),
        body: copy.failed,
        action: copy.signIn,
      }),
    }),
  );
};
