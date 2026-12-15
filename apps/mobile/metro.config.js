const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const config = getDefaultConfig(__dirname);
// Expo SQLite is bundled on web even though the encrypted outbox is native-only.
config.resolver.assetExts.push("wasm");
config.watchFolders = [
  ...config.watchFolders,
  path.resolve(__dirname, "../../packages"),
];
module.exports = config;
