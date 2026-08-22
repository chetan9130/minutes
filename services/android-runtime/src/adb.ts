import { exec, execFile } from "child_process";
import path from "path";
import { config } from "./utils/config";
import { logger } from "./logs";

export const adbPath = path.join(config.androidHome, "platform-tools/adb");

export function runAdbCommand(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(adbPath, args, (err, stdout, stderr) => {
      if (err) {
        logger.error(`ADB command error: adb ${args.join(" ")}`, err);
        return reject(new Error(stderr || err.message));
      }
      resolve(stdout.trim());
    });
  });
}

export async function startAdbServer() {
  logger.info("Starting ADB Server...");
  try {
    await runAdbCommand(["start-server"]);
    logger.info("ADB Server started successfully.");
  } catch (err) {
    logger.error("Failed to start ADB server", err);
  }
}

export async function listDevices(): Promise<Array<{ id: string; type: string }>> {
  try {
    const output = await runAdbCommand(["devices"]);
    const lines = output.split("\n").slice(1); // Skip header "List of devices attached"
    const devices = lines
      .map((line) => {
        const parts = line.split(/\s+/);
        if (parts.length >= 2) {
          return { id: parts[0], type: parts[1] };
        }
        return null;
      })
      .filter((d): d is { id: string; type: string } => d !== null);
    return devices;
  } catch (err) {
    logger.error("Failed to list devices via ADB", err);
    return [];
  }
}

export async function installApk(deviceId: string, apkPath: string): Promise<string> {
  logger.info(`Installing APK to ${deviceId}: ${apkPath}`);
  return runAdbCommand(["-s", deviceId, "install", "-r", "-t", "-d", apkPath]);
}

export async function launchApp(deviceId: string, packageName: string, mainActivity: string): Promise<string> {
  logger.info(`Launching app ${packageName} on ${deviceId}`);
  const activityComponent = `${packageName}/${mainActivity}`;
  return runAdbCommand([
    "-s",
    deviceId,
    "shell",
    "am",
    "start",
    "-n",
    activityComponent,
    "-a",
    "android.intent.action.MAIN",
    "-c",
    "android.intent.category.LAUNCHER",
  ]);
}

export async function getScreenshot(deviceId: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = execFile(adbPath, ["-s", deviceId, "shell", "screencap", "-p"], {
      encoding: "buffer",
      maxBuffer: 10 * 1024 * 1024, // 10MB
    }, (err, stdout, stderr) => {
      if (err) {
        return reject(err);
      }
      // Screencap -p can output CRLF (\r\n) on some older devices/emulators on Windows adb.
      // However inside Linux Docker, it is raw binary LF outputs, which is correct.
      resolve(stdout);
    });
  });
}

export async function injectTouch(deviceId: string, x: number, y: number): Promise<string> {
  return runAdbCommand(["-s", deviceId, "shell", "input", "tap", x.toString(), y.toString()]);
}

export async function injectSwipe(deviceId: string, x1: number, y1: number, x2: number, y2: number, duration = 300): Promise<string> {
  return runAdbCommand([
    "-s",
    deviceId,
    "shell",
    "input",
    "swipe",
    x1.toString(),
    y1.toString(),
    x2.toString(),
    y2.toString(),
    duration.toString(),
  ]);
}

export async function injectText(deviceId: string, text: string): Promise<string> {
  // ADB requires spaces to be escaped or typed as %s
  const escapedText = text.replace(/ /g, "%s").replace(/'/g, "\\'");
  return runAdbCommand(["-s", deviceId, "shell", "input", "text", escapedText]);
}

export async function injectKeyEvent(deviceId: string, keyCode: string): Promise<string> {
  return runAdbCommand(["-s", deviceId, "shell", "input", "keyevent", keyCode]);
}

export async function runShellCommand(deviceId: string, command: string): Promise<string> {
  return runAdbCommand(["-s", deviceId, "shell", command]);
}

export async function getDeviceInfo(deviceId: string) {
  try {
    const manufacturer = await runAdbCommand(["-s", deviceId, "shell", "getprop", "ro.product.manufacturer"]);
    const model = await runAdbCommand(["-s", deviceId, "shell", "getprop", "ro.product.model"]);
    const androidVersion = await runAdbCommand(["-s", deviceId, "shell", "getprop", "ro.build.version.release"]);
    const apiLevel = await runAdbCommand(["-s", deviceId, "shell", "getprop", "ro.build.version.sdk"]);
    
    // Additional metrics
    const cpuInfo = await runAdbCommand(["-s", deviceId, "shell", "getprop", "ro.product.cpu.abi"]);
    const resolution = await runAdbCommand(["-s", deviceId, "shell", "wm", "size"]).then(out => out.replace("Physical size: ", "").trim()).catch(() => "1080x2400");
    
    return {
      deviceId,
      deviceName: `${manufacturer} ${model}`,
      manufacturer,
      model,
      androidVersion,
      apiLevel: parseInt(apiLevel, 10),
      cpu: cpuInfo,
      resolution,
      status: "connected",
    };
  } catch (err) {
    logger.error(`Failed to get device info for ${deviceId}`, err);
    return null;
  }
}

export async function pushFile(deviceId: string, localPath: string, remotePath: string): Promise<string> {
  logger.info(`ADB Push: ${localPath} -> ${remotePath} on ${deviceId}`);
  return runAdbCommand(["-s", deviceId, "push", localPath, remotePath]);
}

export async function pullFile(deviceId: string, remotePath: string, localPath: string): Promise<string> {
  logger.info(`ADB Pull: ${remotePath} -> ${localPath} on ${deviceId}`);
  return runAdbCommand(["-s", deviceId, "pull", remotePath, localPath]);
}

export async function listDirectory(deviceId: string, remoteDir: string): Promise<Array<{ name: string; isDirectory: boolean; size: number }>> {
  const output = await runAdbCommand(["-s", deviceId, "shell", "ls", "-la", remoteDir]);
  const lines = output.split("\n");
  const result: Array<{ name: string; isDirectory: boolean; size: number }> = [];

  for (const line of lines) {
    const parts = line.trim().split(/\s+/);
    if (parts.length >= 8 && parts[0] !== "total") {
      const isDir = parts[0].startsWith("d");
      const name = parts.slice(7).join(" ");
      const size = parseInt(parts[4], 10) || 0;
      if (name !== "." && name !== "..") {
        result.push({ name, isDirectory: isDir, size });
      }
    }
  }

  return result;
}

export async function recordScreen(deviceId: string, durationSeconds = 10, remotePath = "/sdcard/record.mp4"): Promise<string> {
  logger.info(`Starting screenrecord on ${deviceId} for ${durationSeconds}s...`);
  return runAdbCommand([
    "-s",
    deviceId,
    "shell",
    "screenrecord",
    "--time-limit",
    durationSeconds.toString(),
    remotePath,
  ]);
}

export async function getLogcatBuffer(deviceId: string, linesCount = 200): Promise<string> {
  return runAdbCommand(["-s", deviceId, "logcat", "-d", "-t", linesCount.toString()]);
}
