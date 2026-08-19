# Frontend Design Taste Specification

## Intent

Produce distinctive, coherent Reintersect web interfaces without replacing product semantics or
repository implementation conventions.

## Scope

In scope: visual direction, hierarchy, layout composition, interaction states, responsive design,
and anti-generic design review.

Out of scope: routine Svelte implementation, framework selection, dependency installation by
default, product-policy changes, and unrelated copy rewrites.

## Trigger context

Trigger for explicit interface design or substantial redesign requests. Do not trigger for small
component fixes, ordinary Svelte coding, or mechanical CSS changes.

## Runtime contract

- Inspect the existing product surface and design system first.
- Preserve semantics unless the request changes them.
- Defer implementation rules to the Svelte, whitespace, and container-query skills.
- Validate rendered hierarchy, accessibility, and responsive behavior.

## Maintenance

Update when the repository's component system, design tokens, icon library, or responsive
conventions change. Keep framework-specific implementation rules in their owning skills.
