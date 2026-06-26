import { menu } from "@todesktop/client-core";

type ApplicationMenuTemplate = Parameters<typeof menu.buildFromTemplate>[0]["template"];

const defaultApplicationMenuTemplate = [
  { role: "appMenu" },
  { role: "editMenu" },
  { role: "viewMenu" },
  { role: "windowMenu" },
] satisfies ApplicationMenuTemplate;

export const initDesktopApplicationMenu = async () => {
  const applicationMenu = await menu.buildFromTemplate({
    template: defaultApplicationMenuTemplate,
  });

  await menu.setApplicationMenu({ menu: applicationMenu });
};
