import type { CallRoomView } from "$lib/components/calls/room/types";
import type { DocumentPictureInPicture, PictureInPictureMediaSession } from "./types";
import { Option } from "effect";
import { pipTiles } from "./pipTiles";

type DocumentPictureInPictureScope = Window & {
  readonly documentPictureInPicture: DocumentPictureInPicture;
};

const ENTER_PICTURE_IN_PICTURE = "enterpictureinpicture";

const hasDocumentPictureInPicture = (scope: Window): scope is DocumentPictureInPictureScope =>
  "documentPictureInPicture" in scope;

export const documentPictureInPictureOf = (scope: Window) =>
  hasDocumentPictureInPicture(scope) ? scope.documentPictureInPicture : null;

const readRules = Option.liftThrowable((sheet: CSSStyleSheet) =>
  Array.from(sheet.cssRules, (rule) => rule.cssText).join("\n"),
);

const sheetNode = (sheet: CSSStyleSheet, target: Document) =>
  Option.match(readRules(sheet), {
    onSome: (css) => {
      const style = target.createElement("style");

      style.textContent = css;

      return style;
    },
    onNone: () => {
      const link = target.createElement("link");

      link.rel = "stylesheet";
      link.href = sheet.href ?? "";

      return link;
    },
  });

export const copyDocumentLook = (from: Document, to: Document) => {
  to.head.append(...Array.from(from.styleSheets, (sheet) => sheetNode(sheet, to)));
  to.documentElement.className = from.documentElement.className;
  to.documentElement.style.colorScheme = from.documentElement.style.colorScheme;
};

const setEnterHandler = Option.liftThrowable(
  (session: PictureInPictureMediaSession, handler: (() => void) | null) =>
    session.setActionHandler(ENTER_PICTURE_IN_PICTURE, handler),
);

export const listenForAutomaticPictureInPicture = (onEnter: () => void) => {
  if (!("mediaSession" in navigator) || documentPictureInPictureOf(window) === null) return null;

  const session: PictureInPictureMediaSession = navigator.mediaSession;

  if (Option.isNone(setEnterHandler(session, onEnter))) return null;

  return () => {
    setEnterHandler(session, null);
  };
};

const videoIn = (scope: Document, selector: string) =>
  scope.querySelector<HTMLVideoElement>(`${selector} video`);

export const pictureInPictureVideo = (room: CallRoomView, scope: Document) => {
  const share = room.screenShare;

  if (share !== null && share.identity !== room.local.identity) {
    return videoIn(scope, "[data-call-screen-share]");
  }

  const person = pipTiles(room.participants, room.pinnedIdentity).tiles.find(
    (participant) => !participant.isLocal && participant.cameraTrack !== null,
  );

  return person ? videoIn(scope, `[data-join-key="${CSS.escape(person.identity)}"]`) : null;
};
