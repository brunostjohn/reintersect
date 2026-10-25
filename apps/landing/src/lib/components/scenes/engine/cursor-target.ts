const MIN_VISIBLE_OPACITY = 0.05;

const targetCache = new WeakMap<HTMLElement, Map<string, HTMLElement>>();

const inlineOpacity = (node: HTMLElement) =>
  node.style.opacity === "" ? 1 : Number(node.style.opacity);

const opacityWithin = (node: HTMLElement | null, container: HTMLElement): number => {
  if (!node || node === container) return 1;

  const own = inlineOpacity(node);

  return own <= 0 ? 0 : own * opacityWithin(node.parentElement, container);
};

const hasBox = (rect: DOMRect) => rect.width > 0 || rect.height > 0;

const cachedTarget = (container: HTMLElement, key: string) => {
  const node = targetCache.get(container)?.get(key);
  if (!(node && container.contains(node))) return undefined;
  if (opacityWithin(node, container) <= MIN_VISIBLE_OPACITY) return undefined;

  const rect = node.getBoundingClientRect();

  return hasBox(rect) ? { node, rect } : undefined;
};

const queryTarget = (container: HTMLElement, key: string) => {
  const candidates = [...container.querySelectorAll<HTMLElement>(`[data-demo="${key}"]`)]
    .map((node) => ({ node, opacity: opacityWithin(node, container) }))
    .filter(({ opacity }) => opacity > MIN_VISIBLE_OPACITY)
    .toSorted((a, b) => b.opacity - a.opacity);

  for (const { node } of candidates) {
    const rect = node.getBoundingClientRect();
    if (!hasBox(rect)) continue;

    const cache = targetCache.get(container) ?? new Map<string, HTMLElement>();
    cache.set(key, node);
    targetCache.set(container, cache);

    return { node, rect };
  }

  return undefined;
};

export const resolveDemoTarget = (container: HTMLElement, key: string) =>
  cachedTarget(container, key) ?? queryTarget(container, key);

export const measureCursorTarget = (container: HTMLElement, key: string) => {
  const target = resolveDemoTarget(container, key);
  if (!target) return undefined;

  const bounds = container.getBoundingClientRect();
  const { rect } = target;
  const x = rect.left - bounds.left + rect.width * 0.5;
  const y = rect.top - bounds.top + rect.height * 0.5;

  return {
    point: { x, y },
    origin: { x: bounds.width * 0.64, y: bounds.height * 0.68 },
    visible: x >= 4 && x <= bounds.width - 12 && y >= 4 && y <= bounds.height - 24,
  };
};
