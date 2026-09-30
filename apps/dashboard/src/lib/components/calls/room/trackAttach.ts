import type { Track } from "livekit-client";
import type { Attachment } from "svelte/attachments";

const attachments = new WeakMap<Track, Attachment<HTMLMediaElement>>();

export const attachTrack = (track: Track) => {
  const cached = attachments.get(track);

  if (cached) return cached;

  const attachment: Attachment<HTMLMediaElement> = (element) => {
    track.attach(element);

    return () => {
      track.detach(element);
    };
  };

  attachments.set(track, attachment);
  return attachment;
};
