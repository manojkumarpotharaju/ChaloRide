// Expo detects the pnpm/Turborepo monorepo automatically (watchFolders + node_modules resolution).
const { getDefaultConfig } = require('expo/metro-config');
module.exports = getDefaultConfig(__dirname);
