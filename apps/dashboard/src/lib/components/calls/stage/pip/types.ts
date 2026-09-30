export type CallPopOutMode = "document" | "video" | "none";

export interface CallElsewhere {
  readonly openElsewhere: (url: URL) => void;
}

export interface LinkAnchor {
  readonly href: string;
  readonly target: string;
  readonly download: boolean;
}

export interface LinkClick {
  readonly button: number;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly defaultPrevented: boolean;
  readonly anchor: LinkAnchor | null;
}

export interface DocumentPictureInPictureOptions {
  readonly width: number;
  readonly height: number;
}

export interface DocumentPictureInPicture {
  readonly window: Window | null;
  requestWindow(options: DocumentPictureInPictureOptions): Promise<Window>;
}

export interface PictureInPictureMediaSession {
  setActionHandler(action: string, handler: (() => void) | null): void;
}
