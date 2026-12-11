// The test build for real-device acceptance (npm run dist:drive): the release config with the Electron fuses kept,
// marked debuggable (electron/main/hardening.ts) so it keeps CLAUDEBUDDY_* variables, here only to read the signed
// remote config from a file on the test computer while the release repository is not public. Never ship it.
const { build } = require('../package.json');

module.exports = { ...build, extraMetadata: { claudebuddyDebuggable: true }, nsis: { ...build.nsis, artifactName: 'ClaudeBuddy-Setup-${version}-test.exe' }, dmg: { ...build.dmg, artifactName: 'ClaudeBuddy-${version}-test.dmg' } };
