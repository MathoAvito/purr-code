import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { FakeAudioBackend } from "../src/audio/fake/index.js";
import { resolveCliEnv } from "../src/cli/pluginEnv.js";
import { runCli } from "../src/cli/runCli.js";
import { loadConfig } from "../src/config/index.js";
import { ControlPipeClient } from "../src/control/client.js";
import { Daemon } from "../src/daemon/Daemon.js";
import { expectedPluginDataDir } from "../src/install/paths.js";
import { PlaybackController } from "../src/session/PlaybackController.js";
import { daemonIsolationOptions } from "./helpers/controlEndpoint.js";

describe("CLI shares plugin state with hooks (#42)", () => {
  let home: string;
  let pluginRoot: string;
  let pluginData: string;
  const cleanups: Array<() => Promise<unknown>> = [];

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "purrcode-penv-"));
    cleanups.push(() => rm(home, { recursive: true, force: true }));
    pluginData = expectedPluginDataDir(home);
    pluginRoot = join(home, ".claude", "plugins", "cache", "purrcode", "purrcode", "9.9.9");
  });

  afterEach(async () => {
    while (cleanups.length) await cleanups.pop()?.();
  });

  async function installPlugin(): Promise<void> {
    await mkdir(join(pluginRoot, "dist"), { recursive: true });
    await writeFile(join(pluginRoot, "dist", "hook.js"), "");
    await mkdir(join(pluginRoot, "sounds"), { recursive: true });
    await writeFile(join(pluginRoot, "sounds", "sleepy.ogg"), "ogg");
    await mkdir(pluginData, { recursive: true });
  }

  it("leaves config standalone when the plugin is not installed", () => {
    expect(resolveCliEnv({ HOME: home }).CLAUDE_PLUGIN_DATA).toBeUndefined();
  });

  it("points at the installed plugin, but never overrides explicit values", async () => {
    await installPlugin();
    const env = resolveCliEnv({ HOME: home });
    expect(env.CLAUDE_PLUGIN_DATA).toBe(pluginData);
    expect(env.CLAUDE_PLUGIN_ROOT).toBe(pluginRoot);

    const explicit = resolveCliEnv({
      HOME: home,
      CLAUDE_PLUGIN_DATA: "/x/data",
      CLAUDE_PLUGIN_ROOT: "/x/root",
    });
    expect(explicit.CLAUDE_PLUGIN_DATA).toBe("/x/data");
    expect(explicit.CLAUDE_PLUGIN_ROOT).toBe("/x/root");
  });

  it("off and volume from a terminal reach the config the next hook turn reads", async () => {
    await installPlugin();
    const runtimeDir = await mkdtemp(join(tmpdir(), "purrcode-penv-rt-"));
    cleanups.push(() => rm(runtimeDir, { recursive: true, force: true }));
    const env: NodeJS.ProcessEnv = { HOME: home, NO_COLOR: "1", PURRCODE_FAKE_AUDIO: "1" };

    // Real daemon per CLI call, configured by whatever env the CLI hands it.
    const ensureDaemon = async (opts?: { env?: NodeJS.ProcessEnv }) => {
      // `config: undefined` drops the helper's injected default: read the disk.
      const iso = { ...daemonIsolationOptions(runtimeDir), config: undefined };
      const audio = new FakeAudioBackend({ logPath: join(runtimeDir, "f.jsonl"), enabled: true });
      const daemon = new Daemon({
        ...iso,
        idleMs: 60_000,
        audioBackend: audio,
        backendCapabilities: await audio.detect(),
        playback: new PlaybackController({ backend: audio, fadeInMs: 0, fadeOutMs: 0 }),
        watchdogIntervalMs: 0,
        configDir: { env: opts?.env ?? {} },
      });
      await daemon.start();
      const client = new ControlPipeClient({ path: daemon.controlPath });
      await client.ensureConnected(2000);
      const close = client.close.bind(client);
      client.close = () => {
        close();
        stopped = daemon.shutdown();
      };
      return { status: "connected-after-spawn" as const, path: daemon.controlPath, client };
    };
    let stopped: Promise<unknown> = Promise.resolve();

    for (const argv of [["off"], ["volume", "15"]]) {
      const res = await runCli({
        argv,
        env,
        ensureDaemon,
        stdout: () => undefined,
        stderr: () => undefined,
      });
      await stopped;
      expect(res.exitCode).toBe(0);
    }

    // What a hook-spawned daemon loads.
    const hook = loadConfig({ env: { HOME: home, CLAUDE_PLUGIN_DATA: pluginData } }).config;
    expect(hook.enabled).toBe(false);
    expect(hook.volume).toBe(15);
    expect(JSON.parse(await readFile(join(pluginData, "config.json"), "utf8"))).toMatchObject({
      enabled: false,
      volume: 15,
    });
  });
});
