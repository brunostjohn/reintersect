export function auditBlocks({ targetMin, lastSeed, phase = "initial" }) {
  const TARGETS = [
    "button",
    "a[href]",
    "input:not([type=hidden])",
    "select",
    "textarea",
    "[role=button]",
    "[role=checkbox]",
    "[role=radio]",
    "[role=switch]",
    "[role=tab]",
    "[role=menuitem]",
    "[role=combobox]",
  ].join(", ");
  const MEDIA =
    "img, svg, canvas, video, picture, iframe, input, select, textarea, progress, meter";
  const STRUCTURAL = [
    "[role=progressbar]",
    "[role=separator]",
    "[role=meter]",
    "[role=switch]",
    "[role=checkbox]",
    "[role=radio]",
    "[role=slider]",
    "hr",
    "input",
    "select",
    "textarea",
    "progress",
    "meter",
  ].join(", ");
  const TABLE_CELLS = "td, th";
  const NATIVE_SCROLLERS = "textarea, select";
  const CLIPPING = new Set(["hidden", "clip"]);
  const SCROLLING = new Set(["auto", "scroll"]);
  const FLEX_OR_GRID = new Set(["flex", "inline-flex", "grid", "inline-grid"]);
  const SPACING_RADIUS = targetMin / 2;
  const styles = new Map();
  const clipHidden = new Map();

  const styleOf = (element) => {
    if (!styles.has(element)) styles.set(element, getComputedStyle(element));

    return styles.get(element);
  };

  const round = (value) => Math.round(value * 10) / 10;

  const boxOf = (rect) => ({
    left: round(rect.left),
    top: round(rect.top),
    width: round(rect.width),
    height: round(rect.height),
  });

  const edgesOf = (rect) => ({
    left: rect.left,
    right: rect.right,
    top: rect.top,
    bottom: rect.bottom,
  });

  const edgeBoxOf = (edges) => ({
    left: round(edges.left),
    top: round(edges.top),
    width: round(edges.right - edges.left),
    height: round(edges.bottom - edges.top),
  });

  const isRendered = (element) => {
    const style = styleOf(element);

    return (
      style.display !== "none" &&
      style.visibility !== "hidden" &&
      style.visibility !== "collapse" &&
      element.getClientRects().length > 0
    );
  };

  const clipsSubtree = (element) => {
    const style = styleOf(element);

    return style.clip === "rect(0px, 0px, 0px, 0px)" || style.clipPath === "inset(50%)";
  };

  const isClipHidden = (element) => {
    if (!element) return false;
    if (!clipHidden.has(element)) {
      clipHidden.set(element, clipsSubtree(element) || isClipHidden(element.parentElement));
    }

    return clipHidden.get(element);
  };

  const isVisuallyHidden = (element) => {
    const rect = element.getBoundingClientRect();

    return (
      (rect.width <= 1 && rect.height <= 1) ||
      isClipHidden(element) ||
      Number(styleOf(element).opacity) === 0 ||
      element.closest("[aria-hidden=true], [inert]") !== null
    );
  };

  const alphaOf = (color) => {
    if (!color || color === "transparent") return 0;

    const slash = color.match(/\/\s*([\d.]+)(%?)\s*\)$/u);

    if (slash) return Number(slash[1]) / (slash[2] ? 100 : 1);

    const rgba = color.match(/^rgba\((?:[^,]+,){3}\s*([\d.]+)\)$/u);

    return rgba ? Number(rgba[1]) : 1;
  };

  const segmentOf = (element) => {
    const tag = element.tagName.toLowerCase();
    const type = element.getAttribute("data-type");

    if (type) return `${tag}[data-type=${type}]`;

    const siblings = element.parentElement
      ? [...element.parentElement.children].filter((child) => child.tagName === element.tagName)
      : [element];

    return siblings.length > 1 ? `${tag}:nth-of-type(${siblings.indexOf(element) + 1})` : tag;
  };

  const pathOf = (element, frame) =>
    element === frame || !element.parentElement
      ? [segmentOf(element)]
      : [...pathOf(element.parentElement, frame), segmentOf(element)];

  const selectorOf = (element, frame) => pathOf(element, frame).join(" > ");

  const nodeTypeOf = (element) =>
    element.closest("[data-type^=ui]")?.getAttribute("data-type") ?? "unknown";

  const ancestorsWithin = (element, frame) =>
    !element.parentElement || element.parentElement === frame || element === frame
      ? []
      : [element.parentElement, ...ancestorsWithin(element.parentElement, frame)];

  const scrollerOf = (element, frame) =>
    ancestorsWithin(element, frame).find((ancestor) => SCROLLING.has(styleOf(ancestor).overflowX));

  const visibleSpan = (element, frame, rect) =>
    ancestorsWithin(element, frame)
      .filter((ancestor) => CLIPPING.has(styleOf(ancestor).overflowX))
      .reduce(
        (span, ancestor) => {
          const clip = ancestor.getBoundingClientRect();

          return { left: Math.max(span.left, clip.left), right: Math.min(span.right, clip.right) };
        },
        { left: rect.left, right: rect.right },
      );

  const visibleEdges = (element, frame) =>
    ancestorsWithin(element, frame).reduce((edges, ancestor) => {
      const style = styleOf(ancestor);
      const clip = ancestor.getBoundingClientRect();
      const clipsX = CLIPPING.has(style.overflowX);
      const clipsY = CLIPPING.has(style.overflowY);

      return {
        left: clipsX ? Math.max(edges.left, clip.left) : edges.left,
        right: clipsX ? Math.min(edges.right, clip.right) : edges.right,
        top: clipsY ? Math.max(edges.top, clip.top) : edges.top,
        bottom: clipsY ? Math.min(edges.bottom, clip.bottom) : edges.bottom,
      };
    }, edgesOf(element.getBoundingClientRect()));

  const isEmptyEdges = (edges) => edges.right - edges.left <= 0 || edges.bottom - edges.top <= 0;

  const isUndersized = (edges) =>
    edges.right - edges.left < targetMin || edges.bottom - edges.top < targetMin;

  const centreOf = (edges) => ({
    x: (edges.left + edges.right) / 2,
    y: (edges.top + edges.bottom) / 2,
  });

  const distanceToEdges = (point, edges) =>
    Math.hypot(
      Math.max(edges.left - point.x, 0, point.x - edges.right),
      Math.max(edges.top - point.y, 0, point.y - edges.bottom),
    );

  const encloses = (outer, inner) =>
    outer.left <= inner.left + 0.5 &&
    outer.right >= inner.right - 0.5 &&
    outer.top <= inner.top + 0.5 &&
    outer.bottom >= inner.bottom - 0.5;

  function* textNodesOf(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);

    while (walker.nextNode()) yield walker.currentNode;
  }

  const hasAffordance = (element) => {
    const style = styleOf(element);
    const parent = element.parentElement ? styleOf(element.parentElement) : undefined;
    const masked = (candidate) =>
      candidate !== undefined &&
      ((candidate.maskImage && candidate.maskImage !== "none") ||
        (candidate.webkitMaskImage && candidate.webkitMaskImage !== "none"));

    const faded = [...(element.parentElement?.children ?? [])].some(
      (sibling) => sibling.hasAttribute("data-edge-fade") && Number(styleOf(sibling).opacity) > 0,
    );

    return (
      masked(style) ||
      masked(parent) ||
      faded ||
      element.closest("pre") !== null ||
      element.offsetHeight - element.clientHeight > 4
    );
  };

  const explainsClip = (element) => {
    const style = styleOf(element);
    const ellipsis = [element, ...element.querySelectorAll("*")].some(
      (candidate) => styleOf(candidate).textOverflow === "ellipsis",
    );
    const lineClamp = style.getPropertyValue("line-clamp");
    const clamped =
      (style.webkitLineClamp && style.webkitLineClamp !== "none") ||
      (lineClamp !== "" && lineClamp !== "none");
    const titled =
      element.closest("[title], [data-tooltip-trigger]") !== null ||
      element.querySelector("[title], [data-tooltip-trigger]") !== null;

    return ellipsis || clamped || titled || hasAffordance(element);
  };

  const hasContent = (element) =>
    element.textContent.trim() !== "" ||
    element.matches(MEDIA) ||
    element.querySelector(MEDIA) !== null ||
    !["none", "normal"].includes(getComputedStyle(element, "::before").content) ||
    !["none", "normal"].includes(getComputedStyle(element, "::after").content);

  const isFramed = (element) => {
    const style = styleOf(element);
    const sides = ["Top", "Right", "Bottom", "Left"];
    const bordered = sides.filter(
      (side) =>
        Number.parseFloat(style[`border${side}Width`]) > 0 &&
        !["none", "hidden"].includes(style[`border${side}Style`]) &&
        alphaOf(style[`border${side}Color`]) > 0,
    );

    return (
      bordered.length > 1 || style.backgroundImage !== "none" || alphaOf(style.backgroundColor) > 0
    );
  };

  const textRects = (frame) =>
    [...textNodesOf(frame)]
      .filter(
        (node) => node.textContent.trim() && node.parentElement && isRendered(node.parentElement),
      )
      .map((node) => {
        const range = document.createRange();

        range.selectNodeContents(node);

        return { node, rect: range.getBoundingClientRect() };
      });

  const exceeds = (span, frameRect) =>
    span.right > frameRect.right + 1 || span.left < frameRect.left - 1;

  const spanOffsets = (span, frameRect) => ({
    left: round(span.left - frameRect.left),
    right: round(span.right - frameRect.right),
    frameWidth: round(frameRect.width),
  });

  const checkOverflow = ({ frame, frameRect, elements, report, overflowing, insideReported }) => {
    for (const element of elements) {
      if (styleOf(element).position === "fixed" || isVisuallyHidden(element)) continue;
      if (scrollerOf(element, frame) || insideReported(element)) continue;

      const span = visibleSpan(element, frame, element.getBoundingClientRect());

      if (exceeds(span, frameRect)) {
        overflowing.add(element);
        report("overflow", element, spanOffsets(span, frameRect));
      }
    }
  };

  const checkTextOverflow = ({ frame, frameRect, report, overflowing, insideReported }) => {
    for (const { node, rect } of textRects(frame)) {
      const parent = node.parentElement;

      if (scrollerOf(node, frame) || SCROLLING.has(styleOf(parent).overflowX)) continue;
      if (insideReported(parent) || isVisuallyHidden(parent)) continue;

      const span = visibleSpan(node, frame, rect);

      if (exceeds(span, frameRect)) {
        overflowing.add(parent);
        report("text-overflow", parent, {
          text: node.textContent.slice(0, 80),
          ...spanOffsets(span, frameRect),
        });
      }
    }
  };

  const overflowsBox = (element, overflows) => {
    const style = styleOf(element);

    return (
      (overflows.has(style.overflowX) && element.scrollWidth > element.clientWidth + 1) ||
      (overflows.has(style.overflowY) && element.scrollHeight > element.clientHeight + 1)
    );
  };

  const checkClipping = ({ boxes, report }) => {
    for (const element of boxes) {
      const measured = {
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
        scrollHeight: element.scrollHeight,
        clientHeight: element.clientHeight,
      };
      const silentScroll =
        !element.matches(NATIVE_SCROLLERS) &&
        overflowsBox(element, SCROLLING) &&
        !hasAffordance(element);
      const silentClip =
        overflowsBox(element, CLIPPING) &&
        element.textContent.trim() !== "" &&
        !isVisuallyHidden(element) &&
        !explainsClip(element);

      if (silentScroll) report("scroll-no-affordance", element, measured);
      if (silentClip) report("clipped-text", element, measured);
    }
  };

  const flowChildren = (element) =>
    [...element.children]
      .filter((child) => {
        const rect = child.getBoundingClientRect();

        return (
          isRendered(child) &&
          !["absolute", "fixed"].includes(styleOf(child).position) &&
          rect.width > 0 &&
          rect.height > 0
        );
      })
      .slice(0, 80);

  const isStacked = (children) =>
    children.some((child) => {
      const style = styleOf(child);

      return [style.marginLeft, style.marginTop, style.marginRight].some(
        (margin) => Number.parseFloat(margin) < 0,
      );
    });

  const intersection = (first, second) => {
    const a = first.getBoundingClientRect();
    const b = second.getBoundingClientRect();

    return {
      width: Math.min(a.right, b.right) - Math.max(a.left, b.left),
      height: Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top),
    };
  };

  const checkOverlap = ({ frame, boxes, report }) => {
    for (const element of boxes) {
      if (!FLEX_OR_GRID.has(styleOf(element).display)) continue;

      const children = flowChildren(element);

      if (isStacked(children)) continue;

      children.forEach((first, index) => {
        for (const second of children.slice(index + 1)) {
          const { width, height } = intersection(first, second);

          if (width > 1 && height > 1) {
            report("overlap", first, {
              with: selectorOf(second, frame),
              width: round(width),
              height: round(height),
            });
          }
        }
      });
    }
  };

  const isLabelTarget = (element) => element.tagName === "LABEL" && element.control !== null;

  const isTarget = (element) => element.matches(TARGETS) || isLabelTarget(element);

  const effectiveOf = (element) => {
    const label = element.tagName === "INPUT" ? element.labels?.[0] : undefined;

    return label && (label.contains(element) || isClipHidden(element)) ? label : element;
  };

  const enclosingTarget = (effective, frame) =>
    ancestorsWithin(effective, frame).find(
      (ancestor) =>
        isTarget(ancestor) && !(isLabelTarget(ancestor) && ancestor.control === effective),
    );

  const blockOf = (element, frame) =>
    ancestorsWithin(element, frame).find((ancestor) => {
      const { display } = styleOf(ancestor);

      return !display.startsWith("inline") && display !== "contents";
    }) ?? frame;

  const hasSurroundingText = (element, frame) => {
    const block = blockOf(element, frame);

    return [...textNodesOf(block)].some((node) => {
      const parent = node.parentElement;
      const owner = parent?.closest(TARGETS);

      return (
        node.textContent.trim() !== "" &&
        parent !== null &&
        !isClipHidden(parent) &&
        !(owner && block.contains(owner))
      );
    });
  };

  const isUnrelated = (first, second) =>
    first !== second && !first.contains(second) && !second.contains(first);

  const overlayOf = (effective, edges, pool) =>
    pool.find((other) => isUnrelated(other.element, effective) && encloses(other.edges, edges))
      ?.element;

  const spacingConflict = (effective, edges, pool) => {
    const centre = centreOf(edges);

    return pool.find((other) => {
      if (!isUnrelated(other.element, effective)) return false;
      if (distanceToEdges(centre, other.edges) < SPACING_RADIUS) return true;
      if (!isUndersized(other.edges)) return false;

      const otherCentre = centreOf(other.edges);

      return Math.hypot(otherCentre.x - centre.x, otherCentre.y - centre.y) < targetMin;
    })?.element;
  };

  const targetsOf = (frame, boxes) =>
    boxes
      .filter(
        (element) =>
          element.matches(TARGETS) && element.closest("[aria-hidden=true], [inert]") === null,
      )
      .flatMap((element) => {
        const effective = effectiveOf(element);

        if (effective === element && isClipHidden(element)) return [];

        return [
          {
            element,
            effective,
            rect: effective.getBoundingClientRect(),
            edges: visibleEdges(effective, frame),
          },
        ];
      });

  const poolOf = (frame, boxes, targets) =>
    [
      ...new Map([
        ...targets.map((target) => [target.effective, target.edges]),
        ...boxes
          .filter((element) => isLabelTarget(element) && !isClipHidden(element))
          .map((label) => [label, visibleEdges(label, frame)]),
      ]).entries(),
    ]
      .map(([element, edges]) => ({ element, edges }))
      .filter(({ edges }) => !isEmptyEdges(edges));

  const undersizedFinding = ({ element, effective, edges }, frame, pool) => {
    const inline = element.tagName === "A" && styleOf(element).display === "inline";

    if (inline && hasSurroundingText(element, frame)) return undefined;

    const overlay = overlayOf(effective, edges, pool);

    if (overlay) {
      return {
        rule: "nested-target",
        measured: { ...edgeBoxOf(edges), inside: selectorOf(overlay, frame) },
      };
    }

    const near = spacingConflict(effective, edges, pool);

    if (!near) return undefined;

    return {
      rule: inline ? "tiny-inline-link" : "tiny-target",
      measured: { ...edgeBoxOf(edges), near: selectorOf(near, frame) },
    };
  };

  const targetFinding = (target, frame, pool) => {
    const { effective, rect, edges } = target;

    if (rect.width === 0 || rect.height === 0) {
      return { rule: "zero-size-target", measured: boxOf(rect) };
    }
    if (isEmptyEdges(edges)) return undefined;

    const host = enclosingTarget(effective, frame);

    if (host) {
      return {
        rule: "nested-target",
        measured: { ...edgeBoxOf(edges), inside: selectorOf(host, frame) },
      };
    }

    return isUndersized(edges) ? undersizedFinding(target, frame, pool) : undefined;
  };

  const checkTargets = ({ frame, boxes, report }) => {
    const targets = targetsOf(frame, boxes);
    const pool = poolOf(frame, boxes, targets);

    for (const target of targets) {
      const finding = targetFinding(target, frame, pool);

      if (finding) report(finding.rule, target.element, finding.measured);
    }
  };

  const isFrameExempt = (element) =>
    element.matches(TABLE_CELLS) ||
    element.closest(STRUCTURAL) !== null ||
    isVisuallyHidden(element);

  const checkEmptyFrames = ({ boxes, report }) => {
    for (const element of boxes) {
      const rect = element.getBoundingClientRect();

      if (rect.width < 16 || rect.height < 16 || isFrameExempt(element)) continue;
      if (isFramed(element) && !hasContent(element)) report("empty-frame", element, boxOf(rect));
    }
  };

  const checkFrame = ({ section, frame, frameRect, report }) => {
    const sectionRect = section.getBoundingClientRect();
    const notice = section.querySelector("[data-integration-block-notice]");

    if (frameRect.width > sectionRect.width + 1) {
      report("overflow", frame, { frame: boxOf(frameRect), section: boxOf(sectionRect) });
    }
    if (notice) report("fallback", notice, {});
  };

  const CHECKS = {
    initial: [
      checkFrame,
      checkOverflow,
      checkTextOverflow,
      checkClipping,
      checkOverlap,
      checkTargets,
      checkEmptyFrames,
    ],
    expanded: [checkFrame, checkOverflow, checkTextOverflow, checkClipping],
  };

  const auditSection = (section) => {
    const frame = section.querySelector("article[data-type=uiBlock]") ?? section;
    const elements = [...frame.querySelectorAll("*")].filter(isRendered);
    const violations = [];
    const overflowing = new Set();
    const identity = {
      seed: Number(section.dataset.fuzzSeed),
      mode: section.dataset.fuzzMode,
      profile: section.dataset.fuzzProfile,
    };
    const block = {
      section,
      frame,
      frameRect: frame.getBoundingClientRect(),
      elements,
      boxes: elements.filter((element) => !element.closest("svg")),
      overflowing,
      insideReported: (element) =>
        [...overflowing].some((reported) => reported === element || reported.contains(element)),
      report: (rule, element, measured) =>
        violations.push({
          ...identity,
          rule,
          selector: selectorOf(element, frame),
          nodeType: nodeTypeOf(element),
          measured,
        }),
    };

    for (const check of CHECKS[phase]) check(block);

    return {
      violations,
      frame: {
        ...identity,
        selector: selectorOf(frame, frame),
        nodeType: nodeTypeOf(frame),
        height: round(block.frameRect.height),
      },
    };
  };

  const sections = [...document.querySelectorAll("[data-fuzz-seed]")].filter(
    (section) => Number(section.dataset.fuzzSeed) <= lastSeed,
  );
  const audited = sections.map(auditSection);

  return {
    blocks: sections.length,
    violations: audited.flatMap((entry) => entry.violations),
    frames: audited.map((entry) => entry.frame),
  };
}
