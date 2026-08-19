---
name: image-to-code
description: Image-first implementation for visually important web work. Use only when the user explicitly requests image-to-code, asks to generate a visual reference before implementation, or supplies a target design image to reproduce; do not trigger for ordinary frontend work.
---

# Image To Code

Use an image reference to make important visual decisions concrete, then implement it in the
existing product stack. The image is evidence for composition and appearance, not permission to
change product semantics or architecture.

For Reintersect implementation, load `design-taste-frontend`, `svelte-code-writer`,
`svelte5-best-practices`, `prefer-container-queries`, and `whitespace-rhythm` as applicable.

## Choose the path

| Input | Action |
| --- | --- |
| User supplied a target image | Inspect it at readable resolution, identify its system, then implement |
| User explicitly requested a generated reference | Generate the minimum set of readable references needed, inspect them, then implement |
| Brief has several visually distinct sections | Generate separate section references when one full-page image would make details unreadable |
| Existing product surface needs a normal change | Do not use this skill; follow repository frontend skills directly |

Do not crop a tiny region from an old composite when the missing detail needs a new readable
reference. Regenerate the specific section or state instead.

## Preserve semantics

Before image work, inventory:

- exact product copy and real data fields;
- primary task and actions;
- loading, empty, error, permission, selected, disabled, and destructive states;
- existing components, tokens, typography, icons, and interaction patterns;
- narrow and wide container behavior;
- accessibility and keyboard requirements.

Do not invent metrics, testimonials, features, navigation, or calls to action to fill a composition.
Do not replace working information architecture merely because the reference suggests a different
product.

## Generate references

Prompt for the actual product, content density, platform, visual direction, and required state.
Require:

- a clear primary hierarchy;
- legible real copy at the target viewport;
- one coherent palette and material system;
- implementation-feasible geometry;
- visible interaction states when relevant;
- varied section composition without arbitrary pattern switching;
- enough whitespace for comprehension without hiding required content.

Avoid tiny all-in-one boards, nested card grids, fake dashboards, ornamental labels, generic
marketing copy, illegible microtext, decorative charts, and visual effects that cannot survive a
responsive implementation.

## Analyze before coding

Record the reference's observable decisions:

1. page and container geometry;
2. section order and dominant visual anchors;
3. typography scale, line length, weight, and alignment;
4. spacing rhythm and grouping;
5. surface, border, radius, shadow, and color roles;
6. component states and interaction affordances;
7. image treatment and crop behavior;
8. responsive implications and unresolved details.

Separate observed facts from implementation choices. Resolve unclear product behavior from current
code, not from the image.

## Implement

- Reuse the repository design system and existing Svelte components.
- Translate appearance into semantic tokens and established utilities.
- Preserve exact copy, authorization, events, forms, URLs, and data ownership.
- Prefer container-responsive layout and content-driven wrapping.
- Keep decorative layers non-interactive and out of the accessibility tree.
- Implement required states, not only the reference's ideal state.
- Use existing icon and motion dependencies. Do not add a package for one visual flourish.
- Do not add code comments or a parallel state abstraction.

## Compare and refine

Render at the reference size and representative narrow/wide containers. Compare hierarchy,
geometry, typography, spacing, color, imagery, and states. Fix the largest perceptual difference
first. Regenerate a focused reference only when the image leaves a material detail unresolved.

Stop when the implementation matches the intended visual system and product semantics; do not keep
adding novelty after the hierarchy is correct.

## Validation

- Inspect the rendered result rather than relying only on source.
- Verify keyboard behavior, focus, labels, contrast, reduced motion, and overflow.
- Verify loading, empty, error, and permission states.
- Run Svelte inspection/autofix and focused package validation.
- Report which details came from the image, which came from repository semantics, and any deliberate
  divergence.
