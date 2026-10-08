import { permissions } from "@livekit/react-native-webrtc";
import { Option, Schema } from "effect";
import { useCallback, useEffect, useState } from "react";
import { AppState, Linking } from "react-native";

export type MediaKind = "camera" | "microphone";

export type MediaPermission = "granted" | "denied" | "prompt";

type MediaPermissions = Record<MediaKind, MediaPermission | null>;

const decodePermission = Schema.decodeUnknownOption(Schema.Literal("granted", "denied", "prompt"));

const queryPermission = async (kind: MediaKind) => {
  const status: unknown = await permissions.query({ name: kind }).catch(() => "prompt");

  return Option.getOrElse(decodePermission(status), (): MediaPermission => "prompt");
};

const requestPermission = async (kind: MediaKind) => {
  const granted: unknown = await permissions.request({ name: kind }).catch(() => false);

  return granted === true;
};

export const openAppSettings = () => {
  void Linking.openSettings();
};

export const useMediaPermissions = () => {
  const [state, setState] = useState<MediaPermissions>({ camera: null, microphone: null });

  const refresh = useCallback(async () => {
    const [camera, microphone] = await Promise.all([
      queryPermission("camera"),
      queryPermission("microphone"),
    ]);

    setState({ camera, microphone });
  }, []);

  useEffect(() => {
    void refresh();

    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") void refresh();
    });

    return () => subscription.remove();
  }, [refresh]);

  const ensure = useCallback(async (kind: MediaKind) => {
    const current = await queryPermission(kind);
    const settled = current === "prompt" ? await requestPermission(kind) : current === "granted";

    setState((previous) => ({ ...previous, [kind]: settled ? "granted" : "denied" }));

    return settled;
  }, []);

  return { ...state, ensure };
};
