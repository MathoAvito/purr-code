import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import {
  expectedPluginDataDir,
  findCachedPluginRoot,
  resolveMarketplacePath,
} from "../install/paths.js";
import { pluginDataFromEnv, pluginRootFromEnv } from "../plugin/env.js";

/**
 * Environment for CLI commands that share state with the hook-spawned daemon.
 *
 * Claude Code sets `CLAUDE_PLUGIN_DATA` / `CLAUDE_PLUGIN_ROOT` for hooks only. A
 * terminal `purrcode volume 15` has neither, so without this it would write the
 * standalone config while the next turn's daemon reads the plugin's (#42), and
 * look for bundled sounds outside the package. Values already set always win.
 *
 * Not for install/uninstall: the stable marketplace path derives from the
 * standalone data dir.
 */
export function resolveCliEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const home = env.HOME?.trim() || homedir();
  const next: NodeJS.ProcessEnv = { ...env };

  const cachedRoot = findCachedPluginRoot(home);
  if (pluginDataFromEnv(env) === undefined) {
    const data = expectedPluginDataDir(home);
    if (existsSync(data) || cachedRoot !== undefined) next.CLAUDE_PLUGIN_DATA = data;
  }
  if (pluginRootFromEnv(env) === undefined) {
    const root = cachedRoot ?? packagedPluginRoot(env);
    if (root !== undefined && existsSync(join(root, "sounds"))) next.CLAUDE_PLUGIN_ROOT = root;
  }
  return next;
}

/** Plugin tree shipped with this CLI — has the sounds even before `install`. */
function packagedPluginRoot(env: NodeJS.ProcessEnv): string | undefined {
  try {
    const root = join(resolveMarketplacePath({ env }), "plugins", "purrcode");
    // An unassembled checkout has only license metadata here; keep the repo fallback.
    return existsSync(join(root, "sounds", "sleepy.ogg")) ? root : undefined;
  } catch {
    return undefined;
  }
}
