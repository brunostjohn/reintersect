import type {
  CallDeviceKind,
  LiveCallAnalytics,
  LiveCallEvent,
} from "@/components/calls/stage/types";
import { m } from "@reintersect/copy/messages";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { trackLiveCallEvent } from "@/components/calls/stage/callAnalytics";
import { LiveCallRoom } from "@/components/calls/stage/liveCallRoom";
import { showToast } from "@/lib/toast";

const DEVICE_ERRORS: Record<CallDeviceKind, string> = {
  microphone: m.mobile_calls_device_error_microphone(),
  camera: m.mobile_calls_device_error_camera(),
};

export const useLiveCallRoom = (analytics: LiveCallAnalytics, memberWorkspace: string | null) => {
  const [room] = useState(
    () =>
      new LiveCallRoom((event: LiveCallEvent) => {
        trackLiveCallEvent(analytics, event);

        if (event.type === "deviceError") {
          showToast({ kind: "error", title: DEVICE_ERRORS[event.kind] });
        }
      }, memberWorkspace),
  );
  const snapshot = useSyncExternalStore(room.subscribe, room.getSnapshot);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
      void room.destroy();
    };
  }, [room]);

  return { room, snapshot, mounted };
};
