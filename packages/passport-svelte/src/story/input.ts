import type { Attachment } from "svelte/attachments";
import type { StoryClock } from "./types";
import { Option, Record } from "effect";
import { on } from "svelte/events";
import { StoryEvent } from "./machine";

export const HOLD_MS = 220;

const TAP_SLOP_PX = 10;

const PREV_ZONE = 0.3;

// i18n-ignore: CSS selector for focused controls
const CONTROLS = "button, a[href], input, select, textarea, [contenteditable='true']";

const STORY_KEYS: Record.ReadonlyRecord<string, StoryEvent> = {
  ArrowRight: StoryEvent.Next(),
  ArrowLeft: StoryEvent.Prev(),
  " ": StoryEvent.TogglePause(),
  Escape: StoryEvent.Skip(),
};

interface StoryPress {
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
  readonly moved: boolean;
  readonly held: boolean;
  readonly cancelHold: () => void;
}

export interface StoryInputOptions {
  readonly clock: StoryClock;
  readonly active: () => boolean;
  readonly send: (event: StoryEvent) => void;
}

export const storyInput =
  ({ clock, active, send }: StoryInputOptions): Attachment<HTMLElement> =>
  (element) => {
    const pressing: { current: StoryPress | null } = { current: null };

    const release = () => {
      const press = pressing.current;

      if (press === null) return;

      press.cancelHold();
      pressing.current = null;

      if (press.held) send(StoryEvent.Release());
    };

    const holdReached = (pointerId: number) => {
      const press = pressing.current;

      if (press === null || press.pointerId !== pointerId || press.moved) return;

      pressing.current = { ...press, held: true };
      send(StoryEvent.Hold());
    };

    const pointerDown = (event: PointerEvent) => {
      if (!(active() && event.isPrimary) || event.button > 0) return;

      const { pointerId } = event;

      pressing.current?.cancelHold();
      pressing.current = {
        pointerId,
        x: event.clientX,
        y: event.clientY,
        moved: false,
        held: false,
        cancelHold: clock.delay(() => holdReached(pointerId), HOLD_MS),
      };
    };

    const pointerMove = (event: PointerEvent) => {
      const press = pressing.current;

      if (press === null || press.pointerId !== event.pointerId || press.moved) return;
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) <= TAP_SLOP_PX) return;

      if (!press.held) press.cancelHold();

      pressing.current = { ...press, moved: true };
    };

    const pointerUp = (event: PointerEvent) => {
      const press = pressing.current;

      if (press === null || press.pointerId !== event.pointerId) return;

      release();

      if (press.held || press.moved) return;

      const bounds = element.getBoundingClientRect();
      const backward = event.clientX - bounds.left < bounds.width * PREV_ZONE;

      send(backward ? StoryEvent.Prev() : StoryEvent.Next());
    };

    const keyDown = (event: KeyboardEvent) => {
      if (!active() || event.defaultPrevented || event.repeat) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const { target } = event;
      const onControl =
        target instanceof Element && target !== element && target.closest(CONTROLS) !== null;

      if (event.key === " " && onControl) return;

      Option.match(Record.get(STORY_KEYS, event.key), {
        onNone: () => undefined,
        onSome: (command) => {
          event.preventDefault();
          send(command);
        },
      });
    };

    const stops = [
      on(element, "pointerdown", pointerDown),
      on(element, "pointermove", pointerMove),
      on(element, "pointerup", pointerUp),
      on(element, "pointercancel", release),
      on(element, "pointerleave", release),
      on(window, "keydown", keyDown),
      on(document, "visibilitychange", () =>
        send(document.hidden ? StoryEvent.Hidden() : StoryEvent.Visible()),
      ),
    ];

    element.focus({ preventScroll: true });

    return () => {
      release();

      for (const stop of stops) stop();
    };
  };
