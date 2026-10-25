import type { CallSummaryOpenSource, RecapPane } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { retryCallProcessing } from "@/components/calls/callApi";
import { joinedParticipants } from "@/components/calls/callCardState";
import { toCallPeople } from "@/components/calls/callPeople";
import { RecapChatPane } from "@/components/calls/recap/RecapChatPane";
import { RecapHeader } from "@/components/calls/recap/RecapHeader";
import { RecapSummaryPane } from "@/components/calls/recap/RecapSummaryPane";
import { RecapTranscriptPane } from "@/components/calls/recap/RecapTranscriptPane";
import { useRecapCall } from "@/components/calls/recap/useRecapCall";
import { useRecapDebrief } from "@/components/calls/recap/useRecapDebrief";
import { useRecapMenu } from "@/components/calls/recap/useRecapMenu";
import { NotFoundState } from "@/components/NotFoundState";
import { HeaderEdgeDepth } from "@/components/native/HeaderEdgeDepth";
import { ReadyVeil } from "@/components/native/ReadyVeil";
import { useHeaderEdgeScroll } from "@/components/native/useHeaderEdgeScroll";
import { useScrollRevealHeader } from "@/components/native/useScrollRevealHeader";
import { useNavTitleFit } from "@/hooks/useNavTitleFit";
import { captureMobileEvent } from "@/lib/analytics";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";

const ALL_PANES: readonly RecapPane[] = ["summary", "transcript", "chat"];
const SUMMARY_ONLY: readonly RecapPane[] = ["summary"];
const MENU_ACTIONS = 1;

export interface RecapScreenProps {
  callId: string;
  initialPane: RecapPane;
  focusSeq: number | undefined;
  focusMessageId: string | undefined;
  source: CallSummaryOpenSource | undefined;
}

export const RecapScreen = ({
  callId,
  initialPane,
  focusSeq: initialFocusSeq,
  focusMessageId,
  source,
}: RecapScreenProps) => {
  const recap = useRecapCall(callId);
  const { call } = recap;
  const [pane, setPane] = useState(initialPane);
  const [focusSeq, setFocusSeq] = useState(initialFocusSeq);
  const [search, setSearch] = useState("");
  const [retrying, setRetrying] = useState(false);
  const opened = useRef(false);
  const edge = useHeaderEdgeScroll();
  const debriefSeen = useRef(false);
  const debrief = useRecapDebrief({
    callId,
    teamId: call?.teamId ?? "",
    summaryAt: call?.summaryAt ?? null,
    enabled: recap.status === "ready",
  });
  const panes = call?.status === "ended" && recap.status !== "deleted" ? ALL_PANES : SUMMARY_ONLY;
  const activePane = panes.includes(pane) ? pane : "summary";

  const retry = async () => {
    setRetrying(true);
    await retryCallProcessing(callId);
    setRetrying(false);
  };

  const menu = useRecapMenu({
    recap,
    onRetry: () => void retry(),
    onDeleted: () => setPane("summary"),
  });
  const navTitle = useNavTitleFit(recap.title, MENU_ACTIONS);
  const reveal = useScrollRevealHeader({
    title: navTitle.title,
    offset: edge.offset,
    trailingActions: MENU_ACTIONS,
  });

  useEffect(() => {
    if (call === undefined || opened.current) return;
    opened.current = true;
    if (source !== undefined && call.postId !== null && call.teamId !== null) {
      captureMobileEvent("call_summary_opened", {
        call_id: callId,
        post_id: call.postId,
        target_circle_id: call.teamId,
        source,
      });
    }
    if (initialPane !== "summary") {
      captureMobileEvent("call_recap_panel_opened", {
        call_id: callId,
        view: initialPane,
        via: "permalink",
        recap_surface: "member",
      });
    }
  }, [call, callId, initialPane, source]);

  useEffect(() => {
    if (debrief === null || debriefSeen.current) return;
    debriefSeen.current = true;
    captureMobileEvent("call_debrief_viewed", { call_id: callId });
  }, [debrief, callId]);

  if (!recap.enabled || recap.missing) return <NotFoundState message={m.calls_recap_missing()} />;

  const changePane = (next: RecapPane, via: "button" | "timestamp") => {
    setPane(next);
    setSearch("");
    if (next !== "summary") {
      captureMobileEvent("call_recap_panel_opened", {
        call_id: callId,
        view: next,
        via,
        recap_surface: "member",
      });
    }
  };

  const renderPanes = (loaded: NonNullable<typeof call>) => {
    const header = (
      <RecapHeader
        facts={{
          startedAt: loaded.startedAt,
          durationSeconds: loaded.durationSeconds,
          degradedGapMinutes: loaded.degraded ? loaded.degradedGapMinutes : null,
          people: toCallPeople(joinedParticipants(loaded.participants), loaded.participants),
        }}
        title={recap.title}
        status={recap.status}
        circle={recap.circle}
        panes={panes}
        pane={activePane}
        onPaneChange={(next) => {
          if (next === "transcript") setFocusSeq(undefined);
          changePane(next, "button");
        }}
        onHeadingLayout={reveal.onHeadingLayout}
      />
    );

    return (
      <>
        {activePane === "summary" ? (
          <RecapSummaryPane
            recap={recap}
            header={header}
            debrief={debrief}
            retrying={retrying}
            onRetry={() => void retry()}
            scrollRef={edge.ref}
            onCite={(seq) => {
              setFocusSeq(seq);
              changePane("transcript", "timestamp");
            }}
          />
        ) : null}
        {activePane === "transcript" ? (
          <RecapTranscriptPane
            callId={callId}
            teamId={loaded.teamId}
            transcriptVersion={recap.transcriptVersion}
            transcribing={recap.status === "transcribing" || recap.status === "open"}
            people={recap.people}
            header={header}
            search={search}
            onSearchChange={setSearch}
            focusSeq={focusSeq}
            scrollRef={edge.ref}
          />
        ) : null}
        {activePane === "chat" ? (
          <RecapChatPane
            callId={callId}
            teamId={loaded.teamId}
            people={recap.people}
            header={header}
            focusMessageId={focusMessageId}
            scrollRef={edge.ref}
          />
        ) : null}
      </>
    );
  };

  return (
    <>
      <Stack.Screen options={reveal.headerOptions} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu
          icon={NATIVE_ICONS.ellipsis}
          iconRenderingMode="template"
          accessibilityLabel={m.calls_recap_menu_actions_label()}
          disabled={menu.length === 0}
        >
          {menu.map((item) => (
            <Stack.Toolbar.MenuAction
              key={item.key}
              icon={NATIVE_ICONS[item.icon]}
              iconRenderingMode="template"
              destructive={item.destructive}
              onPress={item.onPress}
            >
              {item.label}
            </Stack.Toolbar.MenuAction>
          ))}
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
      {call === undefined ? <View className="flex-1 bg-background" /> : renderPanes(call)}
      <ReadyVeil ready={call !== undefined} />
      <HeaderEdgeDepth depth={edge.depth} />
      {navTitle.probe}
    </>
  );
};
