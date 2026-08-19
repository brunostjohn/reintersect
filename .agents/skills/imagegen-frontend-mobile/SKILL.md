---
name: imagegen-frontend-mobile
description: Generate premium mobile-app screen and flow reference images for explicit iOS, Android, or cross-platform design requests. Use only when the user asks for mobile design images or comps; this skill produces images, not implementation code.
---

# Mobile Interface Image Direction

Generate readable, app-native screen references with a coherent flow and visual system. Do not
write application code under this skill.

## Establish the product flow

Identify:

- platform: iOS, Android, or cross-platform neutral;
- user, product job, and entry state;
- screens and decisions required to complete the flow;
- real labels, fields, content, and navigation;
- brand assets and existing visual language;
- device framing preference;
- required light/dark or accessibility considerations.

Do not add onboarding steps, tabs, metrics, social proof, permissions, or premium upsells that the
product did not request.

## Screen count

Generate a separate readable image for each materially distinct screen or state needed to explain
the requested flow. Derive the count from the flow; do not fill a preset screen pack.

Use one image for a single screen. For a short flow, images may share one board only when every
screen remains large and readable. Generate a fresh detailed screen when a state is unclear; do not
crop a tiny region from an earlier composite.

## Platform behavior

- Respect platform safe areas, system regions, navigation conventions, keyboard implications, and
  touch targets.
- Use native-feeling hierarchy and controls without blindly copying a system application.
- Keep cross-platform references neutral when no platform is chosen.
- Show device chrome only when it helps communicate scale or the user asks for a mockup. Keep the
  interface itself dominant.

## Design bible

Keep these consistent across the flow:

- palette and semantic state colors;
- typography roles and readable sizes;
- spacing, radii, borders, and elevation;
- icon and illustration language;
- navigation model and persistent controls;
- field, list, button, and sheet treatment;
- imagery and crop style;
- content density.

Variation should communicate changing task or state, not a different design system on every screen.

## Screen composition

- Make the current task and primary action obvious.
- Keep first screens calm enough to explain the product before asking for commitment.
- Place actions within reachable and expected regions.
- Keep text concise and readable without fake microcopy.
- Show realistic data density and scrolling implications.
- Distinguish navigation, content, and actions without nesting every region in a card.
- Use imagery or texture only when it supports the product tone and preserves contrast.
- Include required validation, error, permission, loading, empty, or completion states when those
  states are part of the requested flow.

## Avoid generic output

- oversized greeting headers with unrelated cards below;
- decorative KPI tiles or charts unsupported by product data;
- excessive pills, floating cards, glass panels, gradients, or glows;
- identical centered layouts on every screen;
- desktop controls shrunk into a phone frame;
- unlabeled icon-only navigation;
- tiny text, unsafe edge placement, or implausible touch targets;
- inconsistent tabs, back behavior, or CTA placement across the flow;
- fake brand marks, testimonials, and store ratings;
- device mockups that obscure the interface.

## Prompt construction

For each screen specify:

1. platform and device aspect;
2. screen purpose and place in the flow;
3. real content and primary action;
4. persistent navigation and prior/next transition;
5. shared design-bible traits;
6. hierarchy, layout, and density;
7. imagery or asset direction;
8. required state and interaction cues;
9. safe-area and readability requirements.

Describe observable choices rather than stacking adjectives such as premium, clean, or modern.

## Review each result

Inspect each image at readable size. Regenerate when:

- text, controls, or navigation are illegible;
- the screen does not advance the stated flow;
- content or product behavior was invented;
- platform regions or touch targets are implausible;
- visual language drifts between screens;
- a mockup frame dominates the app;
- the screen is cluttered with generic decorative UI;
- required error, permission, or completion behavior remains ambiguous.

Return images in flow order with concise screen labels and note any deliberate platform assumptions.
