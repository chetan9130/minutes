import { spawn, execSync, ChildProcess } from "child_process";
import path from "path";
import fs from "fs";
import { config } from "./utils/config";
import { logger, appendEmulatorLog, updateEmulatorStatus } from "./logs";
import { runAdbCommand } from "./adb";

export const emulatorPath = path.join(config.androidHome, "emulator/emulator");
export const avdManagerPath = path.join(config.androidHome, "cmdline-tools/latest/bin/avdmanager");

let activeEmulatorProcess: ChildProcess | null = null;
let currentSessionId: string | null = null;
let currentProjectId: string | null = null;

// Map device configurations to AVD names and profiles
function getAvdConfig(emulatorType: string, androidVersion: string) {
  const cleanType = emulatorType.replace(/\s+/g, "_");
  // Default to API 34 (Android 14) since it will be pre-installed in Docker
  const apiLevel = androidVersion.includes("15") ? "35" : androidVersion.includes("13") ? "33" : "34";
  const systemImage = `system-images;android-${apiLevel};google_apis;x86_64`;
  const avdName = `${cleanType}_API_${apiLevel}`;
  
  // Resolve hardware profile ID
  let deviceProfile = "pixel_8";
  if (emulatorType.toLowerCase().includes("pixel 7")) {
    deviceProfile = "pixel_7";
  } else if (emulatorType.toLowerCase().includes("pixel 9")) {
    deviceProfile = "pixel_9";
  } else if (emulatorType.toLowerCase().includes("tablet")) {
    deviceProfile = "pixel_tablet";
  }

  return { avdName, systemImage, deviceProfile };
}

async function ensureAvdExists(avdName: string, systemImage: string, deviceProfile: string) {
  logger.info(`Verifying AVD exists: ${avdName}`);
  try {
    const avdList = execSync(`${emulatorPath} -list-avds`, { encoding: "utf8" });
    if (avdList.split("\n").includes(avdName)) {
      logger.info(`AVD '${avdName}' already exists.`);
      return;
    }
  } catch (err) {
    logger.warn("Could not list AVDs, attempting creation anyway.", err);
  }

  logger.info(`AVD not found. Creating AVD '${avdName}' with system image '${systemImage}'...`);
  try {
    // Check if the system image is downloaded, if not download it
    const sdkManagerPath = path.join(config.androidHome, "cmdline-tools/latest/bin/sdkmanager");
    logger.info(`Ensuring system image ${systemImage} is installed...`);
    execSync(`yes | ${sdkManagerPath} "${systemImage}"`, { stdio: "inherit" });
    
    // Create AVD
    const createCmd = `echo "no" | ${avdManagerPath} create avd -n "${avdName}" -k "${systemImage}" --device "${deviceProfile}" --force`;
    logger.info(`Executing create command: ${createCmd}`);
    execSync(createCmd, { stdio: "inherit" });
    logger.info(`AVD '${avdName}' created successfully.`);
  } catch (err) {
    logger.error(`Failed to create AVD ${avdName}`, err);
    throw err;
  }
}

export async function startEmulator(
  projectId: string,
  sessionId: string,
  emulatorType: string,
  androidVersion: string
): Promise<void> {
  if (activeEmulatorProcess) {
    logger.info("An emulator is already running. Shutting it down first.");
    await stopEmulator();
  }

  currentSessionId = sessionId;
  currentProjectId = projectId;

  await updateEmulatorStatus(sessionId, "starting");
  await appendEmulatorLog(projectId, sessionId, "info", "system", `Starting emulator: ${emulatorType} (${androidVersion})`);

  const { avdName, systemImage, deviceProfile } = getAvdConfig(emulatorType, androidVersion);

  try {
    // Ensure KVM acceleration is checked
    if (fs.existsSync("/dev/kvm")) {
      await appendEmulatorLog(projectId, sessionId, "verbose", "kvm", "Hardware virtualization /dev/kvm detected.");
    } else {
      await appendEmulatorLog(projectId, sessionId, "warning", "kvm", "KVM virtualization unavailable. Emulator will run in software-only mode (slow).");
    }

    // Ensure AVD is ready
    await ensureAvdExists(avdName, systemImage, deviceProfile);

    // Spawn emulator process
    const emulatorArgs = [
      "-avd", avdName,
      "-no-audio",
      "-no-window",
      "-no-boot-anim",
      "-gpu", "swiftshader_indirect",
      "-cores", "2",
      "-memory", "2048",
      "-no-snapshot-load", // Clean boot
    ];

    logger.info(`Spawning emulator: ${emulatorPath} ${emulatorArgs.join(" ")}`);
    activeEmulatorProcess = spawn(emulatorPath, emulatorArgs, {
      detached: true,
      stdio: "pipe",
    });

    await updateEmulatorStatus(sessionId, "booting");
    await appendEmulatorLog(projectId, sessionId, "info", "kernel", "Loading Android Emulator boot block...");

    activeEmulatorProcess.stdout?.on("data", (data) => {
      logger.debug(`Emulator stdout: ${data}`);
    });

    activeEmulatorProcess.stderr?.on("data", (data) => {
      logger.debug(`Emulator stderr: ${data}`);
    });

    activeEmulatorProcess.on("close", (code) => {
      logger.info(`Emulator process closed with code ${code}`);
      activeEmulatorProcess = null;
      if (currentSessionId) {
        updateEmulatorStatus(currentSessionId, "stopped");
        appendEmulatorLog(projectId, currentSessionId, "info", "system", "Emulator powered off.");
      }
    });

    // Start polling for boot completion
    await waitForBoot(projectId, sessionId);

  } catch (err: any) {
    logger.error("Emulator launch failed", err);
    await updateEmulatorStatus(sessionId, "failed");
    await appendEmulatorLog(projectId, sessionId, "error", "system", `Boot failed: ${err.message}`);
    activeEmulatorProcess = null;
  }
}

async function waitForBoot(projectId: string, sessionId: string): Promise<void> {
  const maxRetries = 60;
  const pollIntervalMs = 2000;
  
  logger.info("Polling for device boot completion via adb getprop...");

  for (let i = 0; i < maxRetries; i++) {
    if (!activeEmulatorProcess) {
      logger.warn("Emulator process terminated during boot polling.");
      return;
    }

    try {
      const bootCompleted = await runAdbCommand(["shell", "getprop", "sys.boot_completed"]);
      if (bootCompleted === "1") {
        logger.info("Emulator booted completely!");
        await appendEmulatorLog(projectId, sessionId, "info", "system", "Android boot complete. Starting UI layout manager.");
        
        // Update Convex status to running
        // Connect default websocket streaming url
        const siteUrl = config.convexSiteUrl;
        const websocketUrl = `ws://localhost:3001/api/emulator/stream?session=${sessionId}`;
        await updateEmulatorStatus(sessionId, "running", websocketUrl);
        
        // Start Logcat forwarding in the background
        forwardLogcat(projectId, sessionId);
        return;
      }
    } catch {
      // ADB command failed, server likely booting up
    }

    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }

  throw new Error("Emulator boot sequence timed out.");
}

export async function stopEmulator(): Promise<void> {
  if (activeEmulatorProcess) {
    logger.info("Stopping emulator...");
    try {
      // ADB soft kill
      await runAdbCommand(["emu", "kill"]);
    } catch {
      // Fallback process kill
      activeEmulatorProcess.kill();
    }
    activeEmulatorProcess = null;
  }
  
  if (currentSessionId) {
    await updateEmulatorStatus(currentSessionId, "stopped");
    currentSessionId = null;
  }
  currentProjectId = null;
}

export async function rotateDevice(deviceId = "emulator-5554", landscape: boolean): Promise<void> {
  logger.info(`Rotating device ${deviceId} to ${landscape ? "landscape" : "portrait"}`);
  // Set rotation setting
  const rotationValue = landscape ? "1" : "0";
  // Disable user auto rotation sensor
  await runAdbCommand(["-s", deviceId, "shell", "content", "insert", "--uri", "content://settings/system", "--bind", "name:s:accelerometer_rotation", "--bind", "value:i:0"]);
  // Force manual rotation
  await runAdbCommand(["-s", deviceId, "shell", "content", "insert", "--uri", "content://settings/system", "--bind", "name:s:user_rotation", "--bind", "value:i:" + rotationValue]);
}

// Spawns adb logcat and forwards logs to Convex emulator logs table
function forwardLogcat(projectId: string, sessionId: string) {
  logger.info(`Starting Logcat streaming for session ${sessionId}`);
  
  // Clear logcat buffer first
  runAdbCommand(["logcat", "-c"]).catch(() => {});

  const logcat = spawn(path.join(config.androidHome, "platform-tools/adb"), ["logcat", "*:V"]);

  logcat.stdout.on("data", (data) => {
    const lines = data.toString().split("\n");
    for (const line of lines) {
      if (!line.trim()) continue;
      // Parse standard logcat format: "MM-DD HH:MM:SS.ms PID TID LEVEL TAG: MESSAGE"
      // e.g. "06-27 12:45:10.123  1234  5678 I ActivityManager: Starting: Intent..."
      const logRegex = /^(\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\.\d{3})\s+(\d+)\s+(\d+)\s+([VDIWE])\s+([^:]+):\s+(.*)$/;
      const match = line.match(logRegex);
      if (match) {
        const levelChar = match[4];
        const tag = match[5].trim();
        const message = match[6];
        
        let level: "verbose" | "debug" | "info" | "warning" | "error" = "info";
        if (levelChar === "V") level = "verbose";
        else if (levelChar === "D") level = "debug";
        else if (levelChar === "W") level = "warning";
        else if (levelChar === "E") level = "error";

        appendEmulatorLog(projectId, sessionId, level, tag, message);
      }
    }
  });

  activeEmulatorProcess?.on("close", () => {
    logcat.kill();
  });
}

export async function createAvd(avdName: string, apiLevel: string, deviceProfile: string = "pixel_8"): Promise<void> {
  const systemImage = `system-images;android-${apiLevel};google_apis;x86_64`;
  await ensureAvdExists(avdName, systemImage, deviceProfile);
}

export async function deleteAvd(avdName: string): Promise<void> {
  logger.info(`Deleting AVD: ${avdName}`);
  execSync(`${avdManagerPath} delete avd -n "${avdName}"`, { stdio: "inherit" });
}

export async function wipeAvdData(avdName: string): Promise<void> {
  logger.info(`Wiping data for AVD: ${avdName}`);
  execSync(`${emulatorPath} -avd "${avdName}" -wipe-data`, { stdio: "inherit" });
}

export async function listAvds(): Promise<string[]> {
  try {
    const avdList = execSync(`${emulatorPath} -list-avds`, { encoding: "utf8" });
    return avdList.split("\n").map((s) => s.trim()).filter(Boolean);
  } catch (err) {
    logger.warn("Could not list AVDs", err);
    return [];
  }
}

