import { PrismaService } from "@reintersect/database";
import { LivePrismaLayer } from "@reintersect/effect/services";
import { Array, Console, Effect, Layer, Option } from "effect";
import { organizationSlug, runBackfillCli } from "#backfills/cli";

const USAGE =
  "Usage: pnpm db:repair:write-back-bindings -- --org=<workspace-slug> | --all [--apply]";

type BindingVerdict = "body_linked" | "unknown_comment" | "write_back_comment";

interface ToolBinding {
  readonly id: string;
  readonly externalRef: string;
  readonly postId: string;
  readonly verdict: BindingVerdict;
}

const bindingVerdict = (bodyLinked: boolean, writtenBack: boolean): BindingVerdict => {
  if (bodyLinked) return "body_linked";

  return writtenBack ? "write_back_comment" : "unknown_comment";
};

const organizationBindings = Effect.fn("writeBackBindingsRepair.read")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;

  const rows = yield* db.postResource.findMany({
    where: { organizationId, boundBy: "tool" },
    select: {
      id: true,
      postId: true,
      externalRef: true,
      resource: { select: { description: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  if (Array.isEmptyReadonlyArray(rows)) return Array.empty<ToolBinding>();

  const writeBacks = yield* db.connectorWriteBack.findMany({
    where: {
      organizationId,
      externalRef: { in: Array.dedupe(Array.map(rows, ({ externalRef }) => externalRef)) },
    },
    select: { externalRef: true },
  });
  const writtenBackRefs = Array.map(writeBacks, ({ externalRef }) => externalRef);

  return Array.map(rows, ({ externalRef, id, postId, resource }) => ({
    id,
    externalRef,
    postId,
    verdict: bindingVerdict(
      resource.description.includes(postId),
      Array.contains(writtenBackRefs, externalRef),
    ),
  }));
});

interface RepairOrganizationOptions {
  readonly apply: boolean;
  readonly name: string;
  readonly organizationId: string;
}

const repairOrganization = Effect.fn("writeBackBindingsRepair.organization")(function* ({
  apply,
  name,
  organizationId,
}: RepairOrganizationOptions) {
  const db = yield* PrismaService;

  const bindings = yield* organizationBindings(organizationId);

  if (Array.isEmptyReadonlyArray(bindings)) {
    return yield* Console.log(`${name}: no provider-sourced bindings.`);
  }

  yield* Console.log(`${name}: ${bindings.length} provider-sourced binding(s).`);
  yield* Effect.forEach(
    bindings,
    ({ externalRef, postId, verdict }) =>
      Console.log(`  ${verdict.padEnd(18)} ${externalRef} -> ${postId}`),
    { discard: true },
  );

  const deletable = Array.filter(bindings, ({ verdict }) => verdict === "write_back_comment");
  const ambiguous = Array.filter(bindings, ({ verdict }) => verdict === "unknown_comment");

  yield* Console.log(
    `  ${deletable.length} caused by the Reintersect write-back comment, ${ambiguous.length} ambiguous comment source(s) left alone.`,
  );

  if (!apply || Array.isEmptyReadonlyArray(deletable)) return;

  const { count } = yield* db.postResource.deleteMany({
    where: { id: { in: Array.map(deletable, ({ id }) => id) } },
  });

  yield* Console.log(`  Deleted ${count} binding(s).`);
});

interface RepairBindingsOptions {
  readonly apply: boolean;
  readonly slug: Option.Option<string>;
}

const repairBindings = Effect.fn("writeBackBindingsRepair.run")(function* ({
  apply,
  slug,
}: RepairBindingsOptions) {
  const db = yield* PrismaService;

  const organizations = yield* db.organization.findMany({
    where: Option.match(slug, { onNone: () => ({}), onSome: (value) => ({ slug: value }) }),
    select: { id: true, name: true },
    orderBy: { createdAt: "asc" },
  });

  if (Array.isEmptyReadonlyArray(organizations)) {
    return yield* Console.log("No workspace matched, nothing was inspected.");
  }

  yield* Effect.forEach(
    organizations,
    ({ id, name }) => repairOrganization({ apply, name, organizationId: id }),
    { discard: true },
  );

  yield* Console.log(
    apply ? "Applied the repair." : "Dry run, nothing was deleted. Pass --apply to delete.",
  );
});

const RepairLive = PrismaService.Default.pipe(Layer.provide(LivePrismaLayer));

runBackfillCli(USAGE, RepairLive, (args) => {
  const slug = organizationSlug(args);

  if (Option.isNone(slug) && !args.includes("--all")) return Console.log(USAGE);

  return repairBindings({ apply: args.includes("--apply"), slug });
});
