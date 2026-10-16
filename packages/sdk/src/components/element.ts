import type { ReintersectChild } from "@reintersect/jsx";
import type { Audience, DateValue } from "./vocabulary";
import { createCatalogElement } from "@reintersect/jsx/internal";
import { Match, Option, pipe } from "effect";
import { fieldName, inputHandleData, sectionName } from "./handles";

export const BLOCK_ELEMENT = "~reintersect/block";

export type Attrs = Readonly<Record<string, unknown>>;

export const catalogElement = (name: string, attrs: Attrs, children?: ReintersectChild) =>
  createCatalogElement(name, { ...attrs, children });

export const audienceAttr = (audience: Audience | undefined) =>
  audience === undefined
    ? undefined
    : Match.value(audience).pipe(
        Match.when("creator", () => ({ kind: "creator" as const })),
        Match.when("admins", () => ({ kind: "roles" as const, roles: ["owner", "admin"] })),
        Match.orElse(({ members }) => ({ kind: "members" as const, memberIds: members })),
      );

export const isoDate = (value: DateValue | undefined) =>
  value === undefined || typeof value === "string" ? value : value.toISOString();

const invalidHandle = (component: string, prop: string, expected: string) =>
  new TypeError(`<${component}> ${prop} must be ${expected}.`);

export const sectionAttr = (component: string, prop: string, value: unknown) =>
  pipe(
    sectionName(value),
    Option.map((handle) => `s:${handle["~reintersect/section"]}`),
    Option.getOrThrowWith(() =>
      invalidHandle(component, prop, "a section handle from the render context (sections.name)"),
    ),
  );

export const inputAttr = (component: string, value: unknown) =>
  pipe(
    inputHandleData(value),
    Option.map((handle) => handle["~reintersect/input"]),
    Option.getOrThrowWith(() =>
      invalidHandle(component, "input", "an input handle from the render context (inputs.name)"),
    ),
  );

export const fieldAttr = (component: string, value: unknown) =>
  pipe(
    fieldName(value),
    Option.map((field) => field["~reintersect/field"]),
    Option.getOrThrowWith(() =>
      invalidHandle(component, "field", "a field from the Form render prop (fields.name)"),
    ),
  );
