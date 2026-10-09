import type { NavDirection, Point } from "#geometry/types.ts";
import type { MapHits, MapView } from "#render/frame.ts";
import type { PassportCapture, PassportScene } from "#types.ts";

export interface WheelInput {
  readonly deltaX: number;
  readonly deltaY: number;
  readonly deltaMode: number;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}

export type WheelAction =
  | { readonly kind: "pinch"; readonly factor: number }
  | { readonly kind: "zoom"; readonly factor: number }
  | { readonly kind: "pan"; readonly dx: number; readonly dy: number }
  | { readonly kind: "ignore" };

export interface WheelActionOptions {
  readonly deltaX: number;
  readonly deltaY: number;
  readonly deltaMode: number;
  readonly ctrlKey: boolean;
  readonly viewportH: number;
  readonly safariGesture: boolean;
}

export interface KeyInput {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}

export type KeyIntent =
  | { readonly kind: "move"; readonly direction: NavDirection }
  | { readonly kind: "pan"; readonly delta: Point }
  | { readonly kind: "zoom"; readonly factor: number }
  | { readonly kind: "fit" }
  | { readonly kind: "home" }
  | { readonly kind: "centre" }
  | { readonly kind: "escape" };

export interface GestureInput {
  readonly scale: number;
  readonly clientX: number;
  readonly clientY: number;
}

export type GesturePhase = "start" | "change" | "end";

export interface SafariGestureStepOptions {
  readonly phase: GesturePhase;
  readonly previous: number | null;
  readonly scale: number;
}

export interface PointerInput {
  readonly id: number;
  readonly pointerType: string;
  readonly button: number;
  readonly x: number;
  readonly y: number;
}

export interface DragPointer {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}

export type DragMove =
  | { readonly kind: "pan"; readonly dx: number; readonly dy: number }
  | {
      readonly kind: "pinch";
      readonly mx: number;
      readonly my: number;
      readonly ratio: number;
      readonly dmx: number;
      readonly dmy: number;
    }
  | { readonly kind: "none" };

export interface SurfaceHandlers {
  readonly wheel: (input: WheelInput, point: Point) => void;
  readonly pointerDown: (input: PointerInput) => void;
  readonly pointerMove: (input: PointerInput) => boolean;
  readonly pointerUp: (input: PointerInput, cancelled: boolean) => void;
  readonly hoverTarget: (point: Point) => boolean;
  readonly doubleClick: (point: Point) => void;
  readonly key: (event: KeyboardEvent) => void;
  readonly gesture: (phase: GesturePhase, scale: number, point: Point) => void;
}

export interface MapViewStateOptions {
  readonly reducedMotion: () => boolean;
}

export interface ZoomAtOptions {
  readonly px: number;
  readonly py: number;
  readonly factor: number;
  readonly tau?: number;
}

export type ZoomNowOptions = Omit<ZoomAtOptions, "tau">;

export interface PinchToOptions {
  readonly mx: number;
  readonly my: number;
  readonly ratio: number;
  readonly dmx: number;
  readonly dmy: number;
}

export interface FlyToOptions {
  readonly to: MapView;
  readonly durMs?: number;
  readonly nowMs: number;
}

export type FocusVia = "pointer" | "keyboard" | "card";

export interface MapControllerOptions {
  readonly scene: PassportScene;
  readonly reducedMotion: () => boolean;
  readonly hits: () => MapHits;
  readonly requestFrame: () => void;
  readonly onBack: () => void;
  readonly capture: PassportCapture;
}

export interface MapEnterOptions {
  readonly intro: boolean;
}
