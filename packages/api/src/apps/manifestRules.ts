import type {
  ReintersectAppManifest,
  ReintersectAppManifestPattern,
  ReintersectAppPublicSuffixList,
  ReintersectAppValidatedManifest,
} from "./types";
import { Array, Either, Option } from "effect";
import { reintersectAppEgressHostOf } from "./egress";
import { commandOptionFindings } from "./manifestCommandRules";
import { manifestFinding } from "./manifestFinding";
import { manifestJsonSchemaComplexity } from "./manifestJsonSchema";
import { compileReferencePattern, REINTERSECT_APP_MAX_PATTERNS } from "./patterns";

interface UniqueList {
  readonly path: ReadonlyArray<string | number>;
  readonly values: ReadonlyArray<string>;
}

const uniqueLists = (manifest: ReintersectAppManifest): ReadonlyArray<UniqueList> => [
  { path: ["scopes"], values: manifest.scopes },
  { path: ["events"], values: manifest.events },
  { path: ["domains"], values: manifest.domains },
  { path: ["egressHosts"], values: manifest.egressHosts },
  { path: ["env"], values: Array.map(manifest.env, (variable) => variable.key) },
  { path: ["blocks"], values: Array.map(manifest.blocks, (block) => block.type) },
  { path: ["references"], values: Array.map(manifest.references, (reference) => reference.kind) },
  { path: ["messageActions"], values: Array.map(manifest.messageActions, (action) => action.id) },
  { path: ["commands"], values: Array.map(manifest.commands ?? [], (command) => command.name) },
  ...Array.map(manifest.commands ?? [], (command, index) => ({
    path: ["commands", index, "options"],
    values: Array.map(command.options, (option) => option.name),
  })),
  ...Array.flatMap(manifest.blocks, (block, index) => [
    { path: ["blocks", index, "sections"], values: block.sections },
    {
      path: ["blocks", index, "actions"],
      values: Array.map(block.actions, (action) => action.name),
    },
    ...Array.map(Object.entries(block.inputs), ([input, definition]) => ({
      path: ["blocks", index, "inputs", input, "values"],
      values: definition.values,
    })),
  ]),
  ...Array.map(manifest.references, (reference, index) => ({
    path: ["references", index, "patterns"],
    values: Array.map(reference.patterns, (pattern) => pattern.id),
  })),
];

const duplicateFinding = ({ path, values }: UniqueList) =>
  Array.findFirst(values, (value, index) =>
    values.indexOf(value) === index
      ? Option.none()
      : Option.some(
          manifestFinding({
            reason: "duplicate",
            message: `"${value}" is declared more than once`,
            path: [...path, index],
          }),
        ),
  );

const endpointFinding = (manifest: ReintersectAppManifest) => {
  if (manifest.hosting === "self" && manifest.endpoint === undefined) {
    return Option.some(
      manifestFinding({
        reason: "endpoint-required",
        message: "Self-hosted apps must declare an endpoint URL",
        path: ["endpoint"],
      }),
    );
  }
  if (manifest.hosting === "reintersect" && manifest.endpoint !== undefined) {
    return Option.some(
      manifestFinding({
        reason: "endpoint-unexpected",
        message: "Apps hosted by Reintersect must not declare an endpoint URL",
        path: ["endpoint"],
      }),
    );
  }
  return Option.none();
};

const scopeFinding = (manifest: ReintersectAppManifest) =>
  Array.findFirst(
    Array.flatMap(manifest.blocks, (block, blockIndex) =>
      Array.flatMap(block.actions, (action, actionIndex) =>
        Array.map(action.scopes, (scope, scopeIndex) => ({
          scope,
          path: ["blocks", blockIndex, "actions", actionIndex, "scopes", scopeIndex],
        })),
      ),
    ),
    ({ scope, path }) =>
      manifest.scopes.includes(scope)
        ? Option.none()
        : Option.some(
            manifestFinding({
              reason: "scope-undeclared",
              message: `Action scope "${scope}" must also be declared in the app's scopes`,
              path,
            }),
          ),
  );

const patternCountFinding = (manifest: ReintersectAppManifest) => {
  const count = Array.reduce(
    manifest.references,
    0,
    (total, reference) => total + reference.patterns.length,
  );

  return Option.liftPredicate(
    manifestFinding({
      reason: "too-many-patterns",
      message: `Apps may declare at most ${REINTERSECT_APP_MAX_PATTERNS} reference patterns (found ${count})`,
      path: ["references"],
    }),
    () => count > REINTERSECT_APP_MAX_PATTERNS,
  );
};

const egressFinding = (
  manifest: ReintersectAppManifest,
  publicSuffixes: ReintersectAppPublicSuffixList,
) =>
  Array.findFirst(manifest.egressHosts, (entry, index) => {
    const host = reintersectAppEgressHostOf(entry);

    return host.startsWith("*.") && publicSuffixes.isPublicSuffix(host.slice(2))
      ? Option.some(
          manifestFinding({
            reason: "public-suffix-host",
            message: `Outbound host "${host}" spans a public suffix: use a registrable domain such as "*.example.${host.slice(2)}"`,
            path: ["egressHosts", index],
          }),
        )
      : Option.none();
  });

const schemaFinding = (manifest: ReintersectAppManifest) =>
  Option.map(manifestJsonSchemaComplexity(manifest), ({ path, message }) =>
    manifestFinding({
      reason: "schema-too-complex",
      message,
      path,
    }),
  );

const compilePatterns = (
  manifest: ReintersectAppManifest,
  publicSuffixes: ReintersectAppPublicSuffixList,
) =>
  Either.all(
    Array.flatMap(manifest.references, (reference, referenceIndex) =>
      Array.map(reference.patterns, (pattern, patternIndex) =>
        Either.map(
          compileReferencePattern(pattern.pattern, {
            publicSuffixes,
            path: ["references", referenceIndex, "patterns", patternIndex, "pattern"],
          }),
          (compiled): ReintersectAppManifestPattern => ({
            kind: reference.kind,
            patternId: pattern.id,
            compiled,
          }),
        ),
      ),
    ),
  );

export interface ValidateReintersectAppManifestOptions {
  readonly publicSuffixes: ReintersectAppPublicSuffixList;
}

export const validateReintersectAppManifest = (
  manifest: ReintersectAppManifest,
  options: ValidateReintersectAppManifestOptions,
) =>
  Either.gen(function* () {
    const firstFinding = Option.firstSomeOf([
      endpointFinding(manifest),
      Array.findFirst(uniqueLists(manifest), duplicateFinding),
      scopeFinding(manifest),
      Array.head(commandOptionFindings(manifest)),
      patternCountFinding(manifest),
      egressFinding(manifest, options.publicSuffixes),
      schemaFinding(manifest),
    ]);

    if (Option.isSome(firstFinding)) return yield* Either.left(firstFinding.value);

    const patterns = yield* compilePatterns(manifest, options.publicSuffixes);

    return { manifest, patterns } satisfies ReintersectAppValidatedManifest;
  });
