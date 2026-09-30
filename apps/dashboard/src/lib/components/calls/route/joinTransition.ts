export interface JoinBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface JoinLayers {
  readonly doorway: HTMLElement;
  readonly stage: HTMLElement;
  readonly signal: AbortSignal;
}

export interface RunJoinTransitionOptions extends JoinLayers {
  readonly swap: () => void;
}

interface Move {
  readonly key: string;
  readonly target: HTMLElement;
  readonly from: JoinBox;
  readonly to: JoinBox;
}

interface Timing {
  readonly duration: number;
  readonly delay?: number;
  readonly easing?: string;
}

type PinnedProperty = "visibility" | "background" | "opacity" | "z-index" | "will-change";

type Pin = readonly [HTMLElement, PinnedProperty, string];

export const JOIN_HOLD_MAX_MS = 2000;

export const JOIN_MORPH_MS = 420;

export const JOIN_ANIMATION_ID = "call-join";

export const JOIN_STAGGER_MS = 40;

export const JOIN_STAGGER_CAP = 6;

const EMPHASIZED = "cubic-bezier(0.2, 0, 0, 1)";
const LOCAL_KEY = "local";
const WALL_OPACITY = 0.45;
// i18n-ignore: CSS will-change property list, never rendered
const LAYERED = "transform, opacity";

const centreOf = (box: JoinBox) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

const contains = (box: JoinBox, point: { x: number; y: number }) =>
  point.x >= box.x &&
  point.x <= box.x + box.width &&
  point.y >= box.y &&
  point.y <= box.y + box.height;

const offset = (from: JoinBox, to: JoinBox) => {
  const start = centreOf(from);
  const end = centreOf(to);

  return `translate(${start.x - end.x}px, ${start.y - end.y}px)`;
};

export const tileMorphFrames = (from: JoinBox, to: JoinBox) => {
  const scaleX = from.width / to.width;
  const scaleY = from.height / to.height;
  const cover = Math.max(scaleX, scaleY);

  return {
    tile: [{ transform: `${offset(from, to)} scale(${scaleX}, ${scaleY})` }, { transform: "none" }],
    content: [{ transform: `scale(${cover / scaleX}, ${cover / scaleY})` }, { transform: "none" }],
  } satisfies Record<string, Keyframe[]>;
};

export const moveFrames = (from: JoinBox, to: JoinBox): Keyframe[] => [
  { transform: offset(from, to) },
  { transform: "none" },
];

export const staggerDelay = (start: number, index: number) =>
  start + Math.min(index, JOIN_STAGGER_CAP) * JOIN_STAGGER_MS;

const boxOf = (element: Element): JoinBox => {
  const { x, y, width, height } = element.getBoundingClientRect();

  return { x, y, width, height };
};

const keyed = (root: HTMLElement) =>
  new Map(
    [...root.querySelectorAll<HTMLElement>("[data-join-key]")].map((element) => [
      element.dataset.joinKey ?? "",
      element,
    ]),
  );

const isTile = (element: HTMLElement) => element.dataset.joinTile !== undefined;

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

const localVideo = (root: HTMLElement) =>
  root.querySelector<HTMLVideoElement>(`[data-join-key="${LOCAL_KEY}"] video`);

export const waitForStage = async ({ doorway, stage, signal }: JoinLayers) => {
  const deadline = performance.now() + JOIN_HOLD_MAX_MS;

  await frame();
  await frame();

  while (!signal.aborted && performance.now() < deadline) {
    const video = localVideo(stage);

    if (localVideo(doorway) === null) return;
    if (video !== null && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return;

    await frame();
  }
};

const play = (element: Element, keyframes: Keyframe[], timing: Timing) =>
  element.animate(keyframes, {
    easing: EMPHASIZED,
    ...timing,
    fill: "both",
    id: JOIN_ANIMATION_ID,
  });

const fadeIn = (element: Element, timing: Timing) =>
  play(element, [{ opacity: 0 }, { opacity: 1 }], { easing: "ease-out", ...timing });

const popIn = (elements: readonly Element[], start: number, from: number) =>
  elements.map((element, index) =>
    play(
      element,
      [
        { opacity: 0, transform: `scale(${from})` },
        { opacity: 1, transform: "none" },
      ],
      { duration: 240, delay: staggerDelay(start, index) },
    ),
  );

const pinAll = (pins: readonly Pin[]) => {
  for (const [element, property, value] of pins) element.style.setProperty(property, value);

  return () => {
    for (const [element, property] of pins) element.style.removeProperty(property);
  };
};

export const promoteStage = (stage: HTMLElement) =>
  pinAll(
    [
      ...stage.querySelectorAll<HTMLElement>(
        "[data-join-key], [data-join-tile], [data-join-content], [data-join-chrome], [data-join-bar], [data-join-bar] > *",
      ),
    ].map((element): Pin => [element, "will-change", LAYERED]),
  );

const measure = ({ doorway, stage }: JoinLayers) => {
  const local = doorway.querySelector(`[data-join-key="${LOCAL_KEY}"]`);
  const cover = local === null ? null : boxOf(local);
  const covered = [
    ...doorway.querySelectorAll<HTMLElement>("[data-join-tile], [data-join-room]"),
  ].filter((tile) => cover !== null && tile !== local && contains(cover, centreOf(boxOf(tile))));
  const sources = keyed(doorway);
  const moves = [...keyed(stage)].flatMap(([key, target]): Move[] => {
    const source = sources.get(key);

    if (source === undefined || covered.includes(source)) return [];

    const from = boxOf(source);

    return from.width === 0 ? [] : [{ key, target, from, to: boxOf(target) }];
  });

  return {
    moves,
    hidden: [...moves.flatMap(({ key }) => sources.get(key) ?? []), ...covered],
  };
};

const morphTile = ({ key, target, from, to }: Move) => {
  const frames = tileMorphFrames(from, to);
  const content = target.querySelector("[data-join-content]");
  const opacity = key === LOCAL_KEY ? 1 : WALL_OPACITY;
  const chrome = [...target.querySelectorAll("[data-join-chrome]")];

  return [
    play(
      target,
      [
        { ...frames.tile[0], opacity },
        { ...frames.tile[1], opacity: 1 },
      ],
      { duration: JOIN_MORPH_MS },
    ),
    ...(content === null ? [] : [play(content, frames.content, { duration: JOIN_MORPH_MS })]),
    ...chrome.map((element) => fadeIn(element, { duration: 160, delay: JOIN_MORPH_MS * 0.55 })),
  ];
};

const revealBar = (stage: HTMLElement, matched: ReadonlySet<HTMLElement>) => {
  const bar = stage.querySelector<HTMLElement>("[data-join-bar]");

  if (bar === null) return [];

  const items = [...bar.children];
  const newcomers = items.filter((item) => ![...matched].some((target) => item.contains(target)));

  if (newcomers.length < items.length) return popIn(newcomers, 60, 0.9);

  return [
    play(
      bar,
      [
        { opacity: 0, transform: "translateY(8px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 300, delay: 60 },
    ),
  ];
};

const morph = (layers: JoinLayers) => {
  const { doorway, stage } = layers;
  const { moves, hidden } = measure(layers);
  const matched = new Set(moves.map((move) => move.target));
  const newcomers = [...stage.querySelectorAll<HTMLElement>("[data-join-tile]")].filter(
    (tile) => !matched.has(tile),
  );
  const status = stage.querySelector<HTMLElement>('[data-join-key="status"]');
  const surfaces = [doorway.firstElementChild, stage.firstElementChild].filter(
    (surface) => surface instanceof HTMLElement,
  );
  const animations = [
    play(doorway, [{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: "ease-out" }),
    ...moves.flatMap((move) =>
      isTile(move.target)
        ? morphTile(move)
        : [play(move.target, moveFrames(move.from, move.to), { duration: JOIN_MORPH_MS })],
    ),
    ...popIn(newcomers, 80, 0.96),
    ...revealBar(stage, matched),
    ...(status === null || matched.has(status)
      ? []
      : [fadeIn(status, { duration: 200, delay: 120 })]),
  ];

  const layered = new Set(
    animations.flatMap(({ effect }) =>
      effect instanceof KeyframeEffect && effect.target instanceof HTMLElement
        ? [effect.target]
        : [],
    ),
  );
  const unpin = pinAll([
    [doorway, "z-index", "20"],
    [stage, "opacity", "1"],
    ...surfaces.map((surface): Pin => [surface, "background", "transparent"]),
    ...hidden.map((source): Pin => [source, "visibility", "hidden"]),
    ...moves
      .filter((move) => !isTile(move.target))
      .map((move): Pin => [move.target, "z-index", "1"]),
    ...[...layered].map((element): Pin => [element, "will-change", LAYERED]),
  ]);

  return { animations, unpin };
};

const reducedMotion = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export const runJoinTransition = async (options: RunJoinTransitionOptions) => {
  const { animations, unpin } = reducedMotion()
    ? { animations: [fadeIn(options.stage, { duration: 150 })], unpin: () => undefined }
    : morph(options);
  const settle = () => {
    for (const animation of animations) animation.cancel();

    unpin();
  };

  options.signal.addEventListener("abort", settle, { once: true });
  await Promise.all(animations.map((animation) => animation.finished.catch(() => undefined)));
  await frame();
  options.signal.removeEventListener("abort", settle);

  if (options.signal.aborted) return;

  options.swap();
  settle();
};
