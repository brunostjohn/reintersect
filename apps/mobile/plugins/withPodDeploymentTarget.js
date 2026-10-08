const { withDangerousMod } = require("expo/config-plugins");
const fs = require("node:fs");
const path = require("node:path");

const APP_IOS_DEPLOYMENT_TARGET = "16.4";

module.exports = function withPodDeploymentTarget(config) {
  return withDangerousMod(config, [
    "ios",
    (cfg) => {
      const podfile = path.join(cfg.modRequest.platformProjectRoot, "Podfile");
      let contents = fs.readFileSync(podfile, "utf8");

      if (!contents.includes("# pod-deployment-target-patch")) {
        const patch = `
    # pod-deployment-target-patch
    targets = installer.pods_project.targets.to_a
    installer.generated_projects.each { |p| targets.concat(p.targets.to_a) }
    targets.uniq.each do |target|
      target.build_configurations.each do |bc|
        current = bc.build_settings['IPHONEOS_DEPLOYMENT_TARGET'].to_f
        bc.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${APP_IOS_DEPLOYMENT_TARGET}' if current < ${APP_IOS_DEPLOYMENT_TARGET}
      end
    end
`;
        contents = contents.replace(/post_install do \|installer\|/, (m) => `${m}\n${patch}`);
        fs.writeFileSync(podfile, contents);
      }
      return cfg;
    },
  ]);
};
