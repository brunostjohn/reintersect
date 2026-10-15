import { expect } from "@playwright/test";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import {
  awaitServerMutations,
  deleteCircle as deleteCircleThroughUI,
  fillCreateCircleDialogFields,
  makeCircleThroughUI,
  openCreateCircleDialog,
  test,
  waitForCircleSidebar,
} from "$e2e/fixtures";
import { TestRuntime } from "$e2e/fixtures/db";
import { openWorkspaceMembers, setWorkspaceMemberRole } from "$e2e/fixtures/settings";
import { shortId } from "$e2e/fixtures/shortId";

const deleteCreatedCircles = (organizationId: string, name: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.team.deleteMany({ where: { orgId: organizationId, name } });
  }).pipe(TestRuntime.runPromise);

test.describe("Creating circles", () => {
  test("admin can create a circle", async ({ adminPage }) => {
    const { name, slug, emoji, deleteCircle } = await makeCircleThroughUI({ page: adminPage });

    await expect(adminPage).toHaveURL(`/circles/${slug}`);
    await expect(adminPage.getByTestId("circleButton").filter({ hasText: name })).toBeVisible();
    await expect(adminPage.getByTestId("circleButton").filter({ hasText: name })).toContainText(
      emoji,
    );

    await deleteCircle();
  });

  test("admin gets a URL generated from the circle name", async ({ adminPage }) => {
    const suffix = shortId();
    const circleName = `E2E Custom ${suffix}`;
    const expectedSlug = `e2e-custom-${suffix}`;
    const { name, slug, emoji, deleteCircle } = await makeCircleThroughUI({
      page: adminPage,
      circleName,
    });

    expect(slug).toBe(expectedSlug);
    await expect(adminPage).toHaveURL(`/circles/${expectedSlug}`);
    await expect(adminPage.getByTestId("circleButton").filter({ hasText: name })).toBeVisible();
    await expect(adminPage.getByTestId("circleButton").filter({ hasText: name })).toContainText(
      emoji,
    );

    await deleteCircle();
  });

  test("admin can create duplicate names with a random suffix", async ({
    adminPage,
    workspaceActors,
  }) => {
    const circleName = `E2E duplicate ${shortId()}`;
    const firstCircle = await makeCircleThroughUI({ page: adminPage, circleName });
    await awaitServerMutations(adminPage);

    await openCreateCircleDialog(adminPage);
    await fillCreateCircleDialogFields({ page: adminPage, name: circleName });

    const createDialog = adminPage.getByRole("dialog", { name: /Create new circle/i });
    const preview = createDialog.getByText(/^Circle URL: \/.+-[a-z0-9]{2}$/);
    await expect(preview).toBeVisible();
    const secondSlug = (await preview.innerText()).replace("Circle URL: /", "");
    expect(secondSlug).toMatch(new RegExp(`^${firstCircle.slug}-[a-z0-9]{2}$`));
    await expect(createDialog.getByRole("button", { name: /^Create$/ })).toBeEnabled();
    await createDialog.getByRole("button", { name: /^Create$/ }).click();
    await expect(adminPage).toHaveURL(`/circles/${secondSlug}`);
    await expect(createDialog).toBeHidden();
    await awaitServerMutations(adminPage);

    const persistedCircles = await Effect.gen(function* () {
      const db = yield* PrismaService;

      return yield* db.team.findMany({
        where: {
          orgId: workspaceActors.workspace.id,
          name: circleName,
          slug: { in: [firstCircle.slug, secondSlug] },
        },
        select: { slug: true },
        orderBy: { slug: "asc" },
      });
    }).pipe(TestRuntime.runPromise);
    expect(persistedCircles).toEqual([{ slug: firstCircle.slug }, { slug: secondSlug }]);

    await deleteCreatedCircles(workspaceActors.workspace.id, circleName);
  });

  test("a name matching an inaccessible private circle gets a random suffix", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    const circleName = `E2E hidden collision ${shortId()}`;
    const privateCircle = await makeCircleThroughUI({
      page: adminPage,
      circleName,
      visibility: "private",
    });
    await awaitServerMutations(adminPage);
    await openWorkspaceMembers(adminPage);
    await setWorkspaceMemberRole({
      page: adminPage,
      memberText: workspaceActors.user.email,
      role: "admin",
    });

    try {
      await userPage.goto("/", { waitUntil: "load" });
      await waitForCircleSidebar(userPage);
      await expect(
        userPage.getByTestId("circleButton").filter({ hasText: circleName }),
      ).toHaveCount(0);

      const ownCircle = await makeCircleThroughUI({ page: userPage, circleName });
      expect(ownCircle.slug).toMatch(new RegExp(`^${privateCircle.slug}-[a-z0-9]{2}$`));
      await expect(userPage).toHaveURL(`/circles/${ownCircle.slug}`);
      await awaitServerMutations(userPage);

      const persistedCircle = await Effect.gen(function* () {
        const db = yield* PrismaService;

        return yield* db.team.findFirstOrThrow({
          where: { orgId: workspaceActors.workspace.id, slug: ownCircle.slug },
          select: {
            name: true,
            visibility: true,
            teamMembers: { select: { memberId: true, role: true } },
          },
        });
      }).pipe(TestRuntime.runPromise);
      expect(persistedCircle).toEqual({
        name: circleName,
        visibility: "private",
        teamMembers: [{ memberId: workspaceActors.user.memberId, role: "owner" }],
      });
    } finally {
      await deleteCreatedCircles(workspaceActors.workspace.id, circleName);
      await openWorkspaceMembers(adminPage);
      await setWorkspaceMemberRole({
        page: adminPage,
        memberText: workspaceActors.user.email,
        role: "member",
      });
    }
  });

  test("admin can delete a circle and recreate it with the same slug", async ({ adminPage }) => {
    const circleName = `E2E recreate ${shortId()}`;
    const circle = await makeCircleThroughUI({ page: adminPage, circleName });
    await awaitServerMutations(adminPage);

    await deleteCircleThroughUI({ page: adminPage, name: circle.name, slug: circle.slug });
    await awaitServerMutations(adminPage);

    const recreatedCircle = await makeCircleThroughUI({ page: adminPage, circleName });

    expect(recreatedCircle.slug).toBe(circle.slug);
    await expect(adminPage).toHaveURL(`/circles/${recreatedCircle.slug}`);

    await recreatedCircle.deleteCircle();
    await awaitServerMutations(adminPage);
  });

  test("cannot submit with an empty name", async ({ adminPage }) => {
    await openCreateCircleDialog(adminPage);

    await fillCreateCircleDialogFields({
      page: adminPage,
      name: `temp-name-${shortId()}`,
    });

    await adminPage.locator("#name").fill("");

    const createDialog = adminPage.getByRole("dialog", { name: /Create new circle/i });
    await expect(createDialog.getByRole("button", { name: /^Create$/ })).toBeDisabled();
    await expect(adminPage).toHaveURL("/");
    await expect(createDialog).toBeVisible();

    await createDialog.getByRole("button", { name: /^Cancel$/ }).click();
    await expect(createDialog).toBeHidden();
  });

  for (const example of [
    { name: "all", slug: /^all-[a-z0-9]{2}$/ },
    { name: "🧭", slug: /^circle$/ },
  ]) {
    test(`admin can create ${example.name} with a usable URL`, async ({
      adminPage,
      workspaceActors,
    }) => {
      const circle = await makeCircleThroughUI({ page: adminPage, circleName: example.name });

      try {
        expect(circle.slug).toMatch(example.slug);
        await awaitServerMutations(adminPage);
      } finally {
        await deleteCreatedCircles(workspaceActors.workspace.id, example.name);
      }
    });
  }
});
