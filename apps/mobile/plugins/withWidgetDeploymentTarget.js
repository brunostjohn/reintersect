const { withXcodeProject } = require("expo/config-plugins");

const APP_IOS_DEPLOYMENT_TARGET = "16.4";
const LINK_CXX_RUNTIME_FLAGS = ['"$(inherited)"', '"-lc++"'];

module.exports = function withWidgetDeploymentTarget(config) {
  return withXcodeProject(config, (cfg) => {
    const project = cfg.modResults;
    const configurations = project.pbxXCBuildConfigurationSection();
    for (const key of Object.keys(configurations)) {
      const entry = configurations[key];
      if (typeof entry !== "object" || !entry.buildSettings) continue;
      const current = String(entry.buildSettings.IPHONEOS_DEPLOYMENT_TARGET ?? "").replaceAll(
        '"',
        "",
      );
      if (current && Number.parseFloat(current) < Number.parseFloat(APP_IOS_DEPLOYMENT_TARGET)) {
        entry.buildSettings.IPHONEOS_DEPLOYMENT_TARGET = `"${APP_IOS_DEPLOYMENT_TARGET}"`;
      }
      if (String(entry.buildSettings.INFOPLIST_FILE ?? "").includes("ExpoWidgetsTarget")) {
        entry.buildSettings.OTHER_LDFLAGS = [...LINK_CXX_RUNTIME_FLAGS];
      }
    }
    return cfg;
  });
};
