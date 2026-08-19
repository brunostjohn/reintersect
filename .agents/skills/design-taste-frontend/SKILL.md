---
name: design-taste-frontend
description: Design or substantially redesign a Reintersect web interface with strong visual hierarchy and product-specific taste. Use for explicit visual design, new page composition, or major UX restyling; do not trigger for routine Svelte implementation, small component fixes, or mechanical styling changes.
---

# Frontend Design Taste

Use this skill to establish visual direction and interaction hierarchy for Reintersect web
surfaces. It does not replace repository implementation skills.

Before editing Svelte, load `svelte-code-writer`, `svelte5-best-practices`, and
`whitespace-rhythm`. Load `prefer-container-queries` for responsive components. Existing product
semantics, design-system primitives, and nearby UI are authoritative.

## Start from the product

Inspect the current surface and answer:

1. What job is the user doing?
2. What is the primary action or decision?
3. What information must be understood before that action?
4. What existing component, token, layout, or interaction already establishes the product language?
5. Which visual deficiency is actually being corrected?

Preserve working information architecture, copy, permissions, keyboard behavior, loading states,
and accessibility unless the request explicitly changes them. A redesign is not permission to
rewrite product semantics.

## Choose one direction

State a short direction before implementation:

- hierarchy: what dominates, supports, and recedes;
- density: compact operational UI or spacious editorial UI;
- geometry: radius, borders, grouping, and container behavior;
- typography: scale and contrast using existing font assets;
- color: existing tokens and the minimum semantic accents;
- motion: which state change benefits from animation, if any.

Commit to one coherent direction. Do not combine unrelated visual motifs or add decorative systems
that compete with the product task.

## Reintersect implementation boundary

- Implement web UI with the repository's Svelte 5 patterns, not React, Next.js, JSX state
  libraries, or React animation packages.
- Reuse `packages/ui` components and existing application primitives before introducing a new
  component or dependency.
- Use `@lucide/svelte` when the current surface uses Lucide. Match existing stroke weight and size.
- Use semantic design tokens and established Tailwind utilities. Do not introduce hard-coded theme
  palettes when an existing token expresses the role.
- Prefer container queries for component responsiveness. Use viewport breakpoints only for genuine
  page-level viewport behavior or established surrounding patterns.
- Do not install a package solely to obtain a visual effect that current CSS, Svelte transitions,
  or existing dependencies can express clearly.
- Do not add code comments. Make structure legible through naming, component boundaries, and types.
- Preserve light/dark support that the owning surface already guarantees. Do not invent a second
  theme requirement or disable an existing one.

## Composition rules

### Hierarchy

- Give the primary task the strongest placement and contrast.
- Use size, weight, spacing, and alignment before adding borders, shadows, or color.
- Keep secondary metadata visibly subordinate but readable.
- Avoid repeated card containers when grouping, headings, or whitespace already establish structure.

### Spacing

- Reuse the local spacing rhythm.
- Group labels with the values or controls they explain.
- Increase space between different tasks; reduce it within one task.
- Align repeated rows and controls to a shared grid.

### Typography

- Use a small, intentional type scale.
- Reserve high-emphasis display treatment for one dominant message or object.
- Keep body copy comfortable at the actual container width.
- Use real product copy during layout work; placeholder prose hides hierarchy problems.

### Color and depth

- Use semantic colors for states such as destructive, warning, success, selection, and focus.
- Keep neutral surfaces quiet enough that content and actions remain primary.
- Use borders or shadows to communicate containment or elevation, not as automatic decoration.
- Avoid gradients, glows, glass effects, and excessive rounding unless the existing product surface
  already establishes them or the user explicitly asks for them.

### Interaction and motion

- Make hover, focus, pressed, disabled, loading, selected, and error states intentional.
- Keep keyboard and pointer behavior equivalent.
- Animate state transitions only when motion clarifies origin, continuity, or completion.
- Respect reduced motion and avoid long entrance sequences on operational screens.

## Responsive behavior

Design from content constraints rather than named devices:

- define what may wrap, truncate, collapse, scroll, or move;
- keep primary actions reachable and labels unambiguous at narrow widths;
- prevent dense toolbars from becoming unlabeled icon collections;
- keep touch targets usable without inflating desktop density;
- test the component inside realistic parent widths, not only full-page viewport presets.

## Anti-slop review

Before handoff, remove:

- generic hero language or invented marketing copy;
- decorative badges, metrics, or charts unsupported by product data;
- nested cards and containers with no semantic grouping role;
- arbitrary accent colors and one-off spacing values;
- icons used where direct text is clearer;
- hidden actions that were previously discoverable;
- animation that delays the user's task;
- new abstractions used by only one trivial expression.

## Validation

Verify:

- the primary task is immediately legible;
- exact product semantics and copy are preserved;
- loading, empty, error, permission, and disabled states remain coherent;
- keyboard navigation, focus visibility, labels, and contrast work;
- narrow and wide containers behave intentionally;
- the implementation uses current Svelte and repository conventions;
- no unnecessary dependency, code comment, or parallel design system was introduced.

Run the Svelte inspection/autofix workflow and the narrow formatting, lint, typecheck, and UI tests
required by the owning package. If the change is visually material, inspect the rendered result at
representative container sizes.
