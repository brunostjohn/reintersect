import type { RecapCall } from "@/components/calls/recap/useRecapCall";
import type { RecapPane } from "@/components/calls/types";
import type { DmCall } from "./types";
import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { retryCallProcessing } from "@/components/calls/callApi";
import { joinedParticipants } from "@/components/calls/callCardState";
import { toCallPeople } from "@/components/calls/callPeople";
import { RecapChatPane } from "@/components/calls/recap/RecapChatPane";
import { RecapHeader } from "@/components/calls/recap/RecapHeader";
import { RecapSummaryPane } from "@/components/calls/recap/RecapSummaryPane";
import { RecapTranscriptPane } from "@/components/calls/recap/RecapTranscriptPane";
import { useRecapDebrief } from "@/components/calls/recap/useRecapDebrief";
import { HeaderEdgeDepth } from "@/components/native/HeaderEdgeDepth";
import { useHeaderEdgeScroll } from "@/components/native/useHeaderEdgeScroll";
import { useScrollRevealHeader } from "@/components/native/useScrollRevealHeader";
import { useNavTitleFit } from "@/hooks/useNavTitleFit";
import { captureMobileEvent } from "@/lib/analytics";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";
import { dmRecapMenu } from "./dmRecapMenu";

const ALL_PANES: readonly RecapPane[] = ["summary", "transcript", "chat"];
const SUMMARY_ONLY: readonly RecapPane[] = ["summary"];
const MENU_ACTIONS = 1;

export interface DmRecapDocumentProps {
  recap: RecapCall;
  call: DmCall;
  partnerMemberId: string;
  initialPane: RecapPane;
  focusSeq: number | undefined;
  focusMessageId: string | undefined;
}

export const DmRecapDocument = ({
  recap,
  call,
  partnerMemberId,
  initialPane,
  focusSeq: initialFocusSeq,
  focusMessageId,
}: DmRecapDocumentProps) => {
  const callId = call.id;
  const [pane, setPane] = useState(initialPane);
  const [focusSeq, setFocusSeq] = useState(initialFocusSeq);
  const [search, setSearch] = useState("");
  const [retrying, setRetrying] = useState(false);
  const debriefSeen = useRef(false);
  const edge = useHeaderEdgeScroll();
  const debrief = useRecapDebrief({
    callId,
    teamId: "",
    summaryAt: call.summaryAt,
    enabled: recap.status === "ready",
  });
  const panes = call.status === "ended" && recap.status !== "deleted" ? ALL_PANES : SUMMARY_ONLY;
  const activePane = panes.includes(pane) ? pane : "summary";

  const retry = async () => {
    setRetrying(true);
    await retryCallProcessing(callId);
    setRetrying(false);
  };

  const menu = dmRecapMenu({
    recap,
    partnerMemberId,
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
    if (initialPane === "summary") return;

    captureMobileEvent("call_recap_panel_opened", {
      call_id: callId,
      view: initialPane,
      via: "permalink",
      recap_surface: "member",
    });
  }, [callId, initialPane]);

  useEffect(() => {
    if (debrief === null || debriefSeen.current) return;

    debriefSeen.current = true;
    captureMobileEvent("call_debrief_viewed", { call_id: callId });
  }, [debrief, callId]);

  const changePane = (next: RecapPane, via: "button" | "timestamp") => {
    setPane(next);
    setSearch("");

    if (next === "summary") return;

    captureMobileEvent("call_recap_panel_opened", {
      call_id: callId,
      view: next,
      via,
      recap_surface: "member",
    });
  };

  const header = (
    <RecapHeader
      facts={{
        startedAt: call.startedAt,
        durationSeconds: call.durationSeconds,
        degradedGapMinutes: call.degraded ? call.degradedGapMinutes : null,
        people: toCallPeople(joinedParticipants(call.participants), call.participants),
      }}
      title={recap.title}
      status={recap.status}
      circle=""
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
      <Stack.Screen options={reveal.headerOptions} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu
          icon={NATIVE_ICONS.ellipsis}
          iconRenderingMode="template"
          accessibilityLabel={m.calls_recap_menu_actions_label()}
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
          teamId={null}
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
          teamId={null}
          people={recap.people}
          header={header}
          focusMessageId={focusMessageId}
          scrollRef={edge.ref}
        />
      ) : null}
      <HeaderEdgeDepth depth={edge.depth} />
      {navTitle.probe}
    </>
  );
};
