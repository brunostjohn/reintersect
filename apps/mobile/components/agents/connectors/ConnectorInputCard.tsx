import type { ConnectorExecuteInputRequest } from "@reintersect/database/agentTranscript";
import type { ReactNode } from "react";
import type { McpInputIssues, McpInputStatus, McpInputValues } from "@/lib/agents/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Either, Match, Option } from "effect";
import { ShieldAlert } from "lucide-react-native";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { AgentPill } from "@/components/agents/AgentPill";
import { Icon } from "@/components/native/Icon";
import {
  answerFailureLine,
  inputExpiredFailure,
  inputOutcomeStatusOf,
  rpcFailureOf,
} from "@/lib/agents/connectorDecisions";
import { initialInputValues, inputAnswersOf, serverInputIssuesOf } from "@/lib/agents/mcpInputForm";
import { inputSectionsOf } from "@/lib/agents/mcpInputSections";
import { haptics } from "@/lib/haptics";
import { useMyMemberId } from "@/lib/member";
import { showToast } from "@/lib/toast";
import { ConnectorDeadline, ConnectorResolvedLine } from "./ConnectorCardParts";
import { McpInputFields } from "./McpInputFields";
import { useAnswerInput } from "./useConnectorDecisions";
import { useNowWhile } from "./useNowWhile";

const NO_ISSUES: McpInputIssues = {};

const resolvedLine = (status: Exclude<McpInputStatus, "pending">, connectorName: string) =>
  Match.value(status).pipe(
    Match.when("sent", () => m.agent_approvals_input_status_sent({ connectorName })),
    Match.when("skipped", () => m.common_status_skipped()),
    Match.when("expired", () => m.agent_approvals_status_expired()),
    Match.exhaustive,
  );

export interface ConnectorInputCardProps {
  request: ConnectorExecuteInputRequest;
  mark: ReactNode;
}

export const ConnectorInputCard = ({ request, mark }: ConnectorInputCardProps) => {
  const { connectorName, requestId } = request;
  const myMemberId = useMyMemberId();
  const sections = useMemo(() => Option.getOrUndefined(inputSectionsOf(request)), [request]);
  const [values, setValues] = useState<McpInputValues>(() =>
    sections === undefined ? {} : initialInputValues(sections),
  );
  const [issues, setIssues] = useState<McpInputIssues>(NO_ISSUES);
  const [decided, setDecided] = useState<McpInputStatus>();
  const nowMs = useNowWhile(decided === undefined);
  const status = decided ?? (request.expiresAt <= nowMs ? "expired" : "pending");
  const requester = request.memberId === myMemberId;
  const answering = status === "pending" && requester;
  const answer = useAnswerInput(requestId, {
    onSuccess: (outcome) => setDecided(inputOutcomeStatusOf(outcome.status)),
    onError: (error) => {
      setDecided(inputExpiredFailure(error) ? "expired" : undefined);
      Option.match(serverInputIssuesOf(rpcFailureOf(error)), {
        onSome: (found) => {
          setIssues(found);
          showToast({ kind: "error", title: m.agent_approvals_input_invalid({ connectorName }) });
        },
        onNone: () => showToast({ kind: "error", title: answerFailureLine(error) }),
      });
    },
  });

  const send = () => {
    if (!answering || sections === undefined) return;
    Either.match(inputAnswersOf(sections, values), {
      onLeft: (problems) => {
        haptics.error();
        setIssues(problems);
      },
      onRight: (answers) => {
        haptics.tap();
        setIssues(NO_ISSUES);
        setDecided("sent");
        answer.mutate({ requestId, action: "accept", answers });
      },
    });
  };

  const skip = () => {
    if (!answering) return;
    haptics.tap();
    setDecided("skipped");
    answer.mutate({ requestId, action: "decline" });
  };

  const change = (key: string) => (field: string, value: string | boolean) =>
    setValues((current) => ({ ...current, [key]: { ...current[key], [field]: value } }));

  return (
    <View testID="connectorInputCard" className="gap-3 rounded-2xl bg-muted/40 p-3">
      <View className="flex-row items-center gap-2.5">
        {mark}
        <View className="min-w-0 flex-1">
          <Text className="font-medium text-foreground text-subhead">
            {m.agent_approvals_input_title({ connectorName })}
          </Text>
          <Text numberOfLines={1} className="text-footnote text-muted-foreground">
            {request.toolTitle}
          </Text>
        </View>
      </View>
      <View className="flex-row items-start gap-1.5">
        <View className="h-[18px] justify-center">
          <Icon icon={ShieldAlert} size={13} tone="secondary" />
        </View>
        <Text className="shrink text-footnote text-muted-foreground">
          {m.agent_approvals_input_source({ connectorName })}
        </Text>
      </View>
      {sections === undefined ? (
        <Text className="text-foreground/90 text-subhead">
          {m.agent_approvals_input_unanswerable({ connectorName })}
        </Text>
      ) : (
        sections.map((section) => (
          <View key={section.key} className="gap-3">
            {section.message ? (
              <View
                accessibilityLabel={m.agent_approvals_input_message_label({ connectorName })}
                className="border-border border-l-2 pl-3"
              >
                <Text className="text-foreground/90 text-subhead">{section.message}</Text>
              </View>
            ) : null}
            {answering && section.fields.length > 0 ? (
              <McpInputFields
                fields={section.fields}
                values={values[section.key] ?? {}}
                issues={issues[section.key] ?? {}}
                onChange={change(section.key)}
              />
            ) : null}
          </View>
        ))
      )}
      {status === "pending" ? (
        <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <ConnectorDeadline
            remainingMs={request.expiresAt - nowMs}
            note={requester ? undefined : m.agent_approvals_input_requester_only()}
          />
          {requester ? (
            <View className="ml-auto flex-row items-center gap-2">
              <AgentPill
                testID="connectorInputSkip"
                tone="outline"
                label={m.agent_approvals_input_skip()}
                onPress={skip}
              />
              {sections === undefined ? null : (
                <AgentPill
                  testID="connectorInputSend"
                  tone="primary"
                  label={m.common_actions_send()}
                  onPress={send}
                />
              )}
            </View>
          ) : null}
        </View>
      ) : (
        <ConnectorResolvedLine status={status} label={resolvedLine(status, connectorName)} />
      )}
    </View>
  );
};
