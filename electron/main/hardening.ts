// Packaged-build hardening that Electron fuses (package.json build.electronFuses) cannot express (Z-02).
// A packaged build refuses to start with a debugging switch on its own command line and never opens DevTools.
// A drive build (npm run dist:drive, build/drive.config.cjs) sets package.json claudebuddyDebuggable: Playwright drives
// it over these very switches.

/** Chromium / Node switches that would let another program inspect or drive ClaudeBuddy */
export const DEBUG_SWITCHES = ['remote-debugging-port', 'remote-debugging-pipe', 'remote-debugging-address', 'inspect', 'inspect-brk', 'inspect-port', 'inspect-publish-uid'];

/** Debugging is allowed in a repo run (`electron .`) and in a drive build, never in a release build */
export const debuggable = (packaged: boolean, packageMeta: { claudebuddyDebuggable?: unknown }): boolean =>
  !packaged || packageMeta.claudebuddyDebuggable === true;

export function removeTestEnvironment(env: NodeJS.ProcessEnv, allowDebug: boolean): void {
  if (allowDebug) return;
  for (const key of Object.keys(env)) if (key.startsWith('CLAUDEBUDDY_')) delete env[key];
}

/** The debugging switches present on the command line (hasSwitch = app.commandLine.hasSwitch) */
export const debugSwitchesIn = (hasSwitch: (name: string) => boolean): string[] => DEBUG_SWITCHES.filter(s => hasSwitch(s));
