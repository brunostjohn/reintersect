import type { BookmarkEditorMode } from "@/components/circles/bookmarkForm";
import type { CloseThen } from "@/components/profileCard/CardFrame";
import type { CircleAboutSource } from "./types";
import { m } from "@reintersect/copy/messages";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { GLASS_SHEET_GRABBER_CLEARANCE, GlassSheet } from "@/components/native/GlassSheet";
import { CardMessage } from "@/components/profileCard/CardFrame";
import { captureMobileEvent } from "@/lib/analytics";
import { CircleAboutList } from "./CircleAboutList";
import { CircleAboutSkeleton } from "./CircleAboutSkeleton";
import { useCircleAboutData } from "./useCircleAboutData";

export interface CircleAboutFollowUps {
  readonly onBookmarkEditor: (mode: BookmarkEditorMode, teamId: string) => void;
  readonly onAddMember: () => void;
}

interface CircleAboutBodyProps extends CircleAboutFollowUps {
  slug: string;
  from: CircleAboutSource;
  closeThen: CloseThen;
  onRetry: () => void;
}

const CircleAboutBody = ({
  slug,
  from,
  closeThen,
  onRetry,
  onBookmarkEditor,
  onAddMember,
}: CircleAboutBodyProps) => {
  const about = useCircleAboutData(slug);
  const captured = useRef<string | null>(null);
  const teamId = about.circle?.id;

  useEffect(() => {
    if (teamId === undefined || captured.current === teamId) return;
    captured.current = teamId;
    captureMobileEvent("circle_about_opened", { target_circle_id: teamId, from });
  }, [teamId, from]);

  if (about.state === "error") {
    return <CardMessage message={m.circle_about_load_failed()} onRetry={onRetry} />;
  }
  if (about.circle === undefined) {
    return (
      <View className="px-4 pb-8" style={{ paddingTop: GLASS_SHEET_GRABBER_CLEARANCE + 16 }}>
        <CircleAboutSkeleton />
      </View>
    );
  }

  return (
    <CircleAboutList
      about={{ ...about, circle: about.circle }}
      slug={slug}
      closeThen={closeThen}
      onBookmarkEditor={onBookmarkEditor}
      onAddMember={onAddMember}
    />
  );
};

export interface CircleAboutSheetProps extends CircleAboutFollowUps {
  slug: string;
  from: CircleAboutSource;
  open: boolean;
  onClose: () => void;
  onDismiss: () => void;
  closeThen: CloseThen;
}

export const CircleAboutSheet = ({
  slug,
  from,
  open,
  onClose,
  onDismiss,
  closeThen,
  onBookmarkEditor,
  onAddMember,
}: CircleAboutSheetProps) => {
  const [attempt, setAttempt] = useState(0);

  return (
    <GlassSheet
      open={open}
      onClose={onClose}
      onDismiss={onDismiss}
      underGrabber
      testID="circleAboutSheet"
    >
      <CircleAboutBody
        key={attempt}
        slug={slug}
        from={from}
        closeThen={closeThen}
        onRetry={() => setAttempt((current) => current + 1)}
        onBookmarkEditor={onBookmarkEditor}
        onAddMember={onAddMember}
      />
    </GlassSheet>
  );
};
