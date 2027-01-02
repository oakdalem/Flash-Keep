const fs = require("fs");
const path = require("path");
const { withDangerousMod } = require("expo/config-plugins");

// Network permissions that the Android template and some library manifests declare. Flash Keep has no network code.
const BLOCKED = ["android.permission.INTERNET", "android.permission.ACCESS_NETWORK_STATE", "android.permission.ACCESS_WIFI_STATE"];

/**
 * Takes the network permissions out of the release build, the one people install.
 *
 * They are removed in the release manifest only, not with `android.blockedPermissions`: a development build loads the
 * app's code from the computer over the network and would no longer start without them.
 */
module.exports = function withNoNetwork(config) {
  return withDangerousMod(config, [
    "android",
    (config) => {
      const dir = path.join(config.modRequest.platformProjectRoot, "app", "src", "release");
      fs.mkdirSync(dir, { recursive: true });
      const lines = BLOCKED.map((name) => `  <uses-permission android:name="${name}" tools:node="remove"/>`).join("\n");
      fs.writeFileSync(
        path.join(dir, "AndroidManifest.xml"),
        `<manifest xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools">\n${lines}\n</manifest>\n`,
      );
      return config;
    },
  ]);
};
