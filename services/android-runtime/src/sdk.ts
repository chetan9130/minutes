import { exec, execSync } from "child_process";
import fs from "fs";
import path from "path";
import { config } from "./utils/config";
import { logger } from "./logs";

const sdkManagerPath = path.join(config.androidHome, "cmdline-tools/latest/bin/sdkmanager");
const sdkManagerLegacyPath = path.join(config.androidHome, "tools/bin/sdkmanager");

function getSdkManagerPath(): string {
  if (fs.existsSync(sdkManagerPath)) return sdkManagerPath;
  if (fs.existsSync(sdkManagerLegacyPath)) return sdkManagerLegacyPath;
  throw new Error(`sdkmanager not found. ANDROID_HOME=${config.androidHome}`);
}

export async function checkAndroidSdk(): Promise<boolean> {
  logger.info(`Checking Android SDK at ANDROID_HOME: ${config.androidHome}`);

  if (!fs.existsSync(config.androidHome)) {
    logger.warn(`ANDROID_HOME directory does not exist: ${config.androidHome}`);
    return false;
  }

  try {
    getSdkManagerPath();
    logger.info("Android SDK verified successfully.");
    return true;
  } catch {
    logger.warn("sdkmanager not found.");
    return false;
  }
}

export function acceptLicenses(): Promise<string> {
  return new Promise((resolve, reject) => {
    logger.info("Accepting Android SDK licenses...");
    try {
      const bin = getSdkManagerPath();
      const cmd = `yes | "${bin}" --licenses`;
      exec(cmd, (err, stdout) => {
        if (err) {
          logger.error("Failed to accept licenses", err);
          return reject(err);
        }
        logger.info("Licenses accepted successfully.");
        resolve(stdout);
      });
    } catch (err: any) {
      reject(err);
    }
  });
}

export interface SdkPackage {
  id: string;
  version: string;
  description: string;
  location: string;
}

/**
 * List all installed SDK packages by parsing `sdkmanager --list_installed`.
 */
export async function listInstalledPackages(): Promise<SdkPackage[]> {
  return new Promise((resolve, reject) => {
    try {
      const bin = getSdkManagerPath();
      exec(`"${bin}" --list_installed`, { env: buildSdkEnv() }, (err, stdout) => {
        if (err) {
          logger.error("Failed to list installed packages", err);
          return reject(err);
        }
        const packages = parseSdkManagerOutput(stdout);
        resolve(packages);
      });
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Install an SDK package (e.g. "platforms;android-34", "build-tools;34.0.0").
 */
export function installPackage(packageId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    logger.info(`Installing SDK package: ${packageId}`);
    try {
      const bin = getSdkManagerPath();
      const cmd = `yes | "${bin}" "${packageId}"`;
      exec(cmd, { env: buildSdkEnv(), timeout: 300_000 }, (err, stdout, stderr) => {
        if (err) {
          logger.error(`Failed to install SDK package '${packageId}'`, err);
          return reject(new Error(stderr || err.message));
        }
        logger.info(`SDK package '${packageId}' installed.`);
        resolve();
      });
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Remove/uninstall an SDK package.
 */
export function removePackage(packageId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    logger.info(`Removing SDK package: ${packageId}`);
    try {
      const bin = getSdkManagerPath();
      exec(`"${bin}" --uninstall "${packageId}"`, { env: buildSdkEnv() }, (err, stdout, stderr) => {
        if (err) {
          logger.error(`Failed to remove SDK package '${packageId}'`, err);
          return reject(new Error(stderr || err.message));
        }
        logger.info(`SDK package '${packageId}' removed.`);
        resolve();
      });
    } catch (err) {
      reject(err);
    }
  });
}

export function installPlatform(version: number): Promise<string> {
  return new Promise((resolve, reject) => {
    logger.info(`Installing Android SDK Platform ${version}...`);
    try {
      const bin = getSdkManagerPath();
      const cmd = `"${bin}" "platforms;android-${version}" "build-tools;${version}.0.0"`;
      exec(cmd, { env: buildSdkEnv() }, (err, stdout, stderr) => {
        if (err) {
          logger.error(`Failed to install SDK Platform ${version}`, err);
          return reject(new Error(stderr || err.message));
        }
        logger.info(`Platform android-${version} installed.`);
        resolve(stdout);
      });
    } catch (err: any) {
      reject(err);
    }
  });
}

// ─── Private Helpers ──────────────────────────────────────────────────────────

function buildSdkEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    ANDROID_HOME: config.androidHome,
    ANDROID_SDK_ROOT: config.androidHome,
    JAVA_HOME: process.env.JAVA_HOME || "/usr/lib/jvm/java-17-openjdk-amd64",
  };
}

/**
 * Parse the tabular output of `sdkmanager --list_installed`.
 * 
 * Output format:
 *   Installed packages:
 *     Path                              | Version | Description               | Location
 *     -------                           | ------- | -----------               | -------
 *     build-tools;34.0.0               | 34.0.0  | Android SDK Build-Tools   | build-tools/34.0.0/
 */
function parseSdkManagerOutput(output: string): SdkPackage[] {
  const packages: SdkPackage[] = [];
  const lines = output.split("\n");

  let inTable = false;
  for (const line of lines) {
    const trimmed = line.trim();

    // Detect table start (skip header/separator rows)
    if (trimmed.startsWith("Path") && trimmed.includes("Version")) {
      inTable = true;
      continue;
    }
    if (!inTable) continue;
    if (trimmed.startsWith("---") || trimmed === "") continue;

    // Parse pipe-delimited row
    const parts = trimmed.split("|").map((p) => p.trim());
    if (parts.length >= 3) {
      packages.push({
        id: parts[0],
        version: parts[1],
        description: parts[2],
        location: parts[3] || "",
      });
    }
  }

  return packages;
}
