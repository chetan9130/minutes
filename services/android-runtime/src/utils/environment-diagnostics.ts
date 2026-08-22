import fs from "fs";
import path from "path";
import os from "os";
import { execSync } from "child_process";
import { logger } from "../logs";

export interface ExecutionEnvInfo {
  isDocker: boolean;
  containerId?: string;
  platform: string;
  arch: string;
  osRelease: string;
  cwd: string;
}

export interface GradleResolutionResult {
  available: boolean;
  executablePath?: string;
  version?: string;
  gradleHome?: string;
  searchedPaths: string[];
  stdout?: string;
  stderr?: string;
  failureReason?: string;
}

/**
 * Identifies whether the current process is running inside a Docker container
 * or directly on the Host system (Windows/Linux/macOS).
 */
export function getExecutionEnvironmentInfo(): ExecutionEnvInfo {
  const isDocker =
    fs.existsSync("/.dockerenv") ||
    (fs.existsSync("/proc/1/cgroup") &&
      fs.readFileSync("/proc/1/cgroup", "utf8").includes("docker"));

  let containerId: string | undefined = undefined;
  if (isDocker) {
    try {
      containerId = os.hostname();
    } catch {
      containerId = "container-unknown";
    }
  }

  return {
    isDocker,
    containerId,
    platform: process.platform,
    arch: process.arch,
    osRelease: os.release(),
    cwd: process.cwd(),
  };
}

/**
 * Searches common system paths on Windows, Linux, and macOS for a valid Gradle installation.
 */
function getCandidateGradlePaths(): string[] {
  const isWin = process.platform === "win32";
  const candidates: string[] = [];

  if (isWin) {
    const systemRoots = ["C:\\Gradle", "C:\\Program Files\\Gradle", "C:\\ProgramData\\Gradle", "C:\\opt\\gradle", "C:\\tools\\gradle"];
    for (const root of systemRoots) {
      if (fs.existsSync(root)) {
        candidates.push(path.join(root, "bin", "gradle.bat"));
        candidates.push(path.join(root, "bin", "gradle.exe"));
        // Check sub-folders like C:\Gradle\gradle-8.7\bin\gradle.bat
        try {
          const subdirs = fs.readdirSync(root, { withFileTypes: true });
          for (const sub of subdirs) {
            if (sub.isDirectory() && sub.name.toLowerCase().startsWith("gradle")) {
              candidates.push(path.join(root, sub.name, "bin", "gradle.bat"));
              candidates.push(path.join(root, sub.name, "bin", "gradle.exe"));
            }
          }
        } catch {}
      }
    }
  } else {
    const commonPaths = [
      "/usr/bin/gradle",
      "/usr/local/bin/gradle",
      "/opt/gradle/bin/gradle",
      "/usr/share/gradle/bin/gradle",
    ];
    candidates.push(...commonPaths);

    // Search /opt/ for gradle-x.y folders
    if (fs.existsSync("/opt")) {
      try {
        const optEntries = fs.readdirSync("/opt", { withFileTypes: true });
        for (const entry of optEntries) {
          if (entry.isDirectory() && entry.name.toLowerCase().startsWith("gradle")) {
            candidates.push(path.join("/opt", entry.name, "bin", "gradle"));
          }
        }
      } catch {}
    }
  }

  return Array.from(new Set(candidates));
}

/**
 * Executes `where gradle` (Windows) or `which gradle` (Linux/macOS)
 */

export function runWhichGradle(env: NodeJS.ProcessEnv): { found: boolean; path?: string; output: string } {
  const cmd = process.platform === "win32" ? "where gradle" : "which gradle";
  try {
    const out = execSync(cmd, { encoding: "utf8", env, stdio: ["pipe", "pipe", "pipe"], timeout: 5000 });
    const line = out.split("\n")[0]?.trim();
    return { found: !!line && fs.existsSync(line), path: line, output: out.trim() };
  } catch (err: any) {
    const errStr = err.stderr?.toString() || err.message || "Not found on PATH";
    return { found: false, output: errStr.trim() };
  }
}

/**
 * Tests `gradle --version` using a given executable or current PATH.
 */
function testGradleVersion(executablePath: string | undefined, env: NodeJS.ProcessEnv): { success: boolean; version?: string; stdout: string; stderr: string } {
  const cmd = executablePath ? `"${executablePath}" --version` : "gradle --version";
  try {
    const out = execSync(cmd, { encoding: "utf8", env, stdio: ["pipe", "pipe", "pipe"], timeout: 15000 });
    const match = out.match(/Gradle\s+([\d.]+)/i);
    const ver = match ? match[1] : out.split("\n")[0].trim();
    return { success: true, version: ver, stdout: out.trim(), stderr: "" };
  } catch (err: any) {
    const stdout = err.stdout?.toString() || "";
    const stderr = err.stderr?.toString() || err.message || "";
    return { success: false, stdout: stdout.trim(), stderr: stderr.trim() };
  }
}

/**
 * Resolves System Gradle by:
 * 1. Testing `gradle` on PATH.
 * 2. If missing, searching candidate installation paths.
 * 3. Prepending discovered `bin/` directory to `env.PATH` and setting `env.GRADLE_HOME`.
 * 4. Re-testing `gradle --version`.
 */
export function resolveSystemGradle(env: NodeJS.ProcessEnv): GradleResolutionResult {
  const searchedPaths: string[] = [];

  // Step 1: Check `where/which gradle`
  const whichResult = runWhichGradle(env);
  searchedPaths.push(`PATH query (${process.platform === "win32" ? "where" : "which"} gradle): ${whichResult.output}`);

  if (whichResult.found && whichResult.path) {
    const testRes = testGradleVersion(whichResult.path, env);
    if (testRes.success && testRes.version) {
      return {
        available: true,
        executablePath: whichResult.path,
        version: testRes.version,
        gradleHome: path.dirname(path.dirname(whichResult.path)),
        searchedPaths,
        stdout: testRes.stdout,
        stderr: testRes.stderr,
      };
    }
  }

  // Step 2: Try executing `gradle --version` directly on PATH
  const directTest = testGradleVersion(undefined, env);
  if (directTest.success && directTest.version) {
    return {
      available: true,
      executablePath: "gradle",
      version: directTest.version,
      searchedPaths,
      stdout: directTest.stdout,
      stderr: directTest.stderr,
    };
  }

  // Step 3: Deep search candidate paths
  const candidatePaths = getCandidateGradlePaths();
  for (const candPath of candidatePaths) {
    searchedPaths.push(candPath);
    if (fs.existsSync(candPath)) {
      const binDir = path.dirname(candPath);
      const gradleHome = path.dirname(binDir);

      // Auto-repair PATH for current process environment
      const sep = process.platform === "win32" ? ";" : ":";
      env.PATH = `${binDir}${sep}${env.PATH || ""}`;
      env.GRADLE_HOME = gradleHome;
      process.env.PATH = env.PATH;
      process.env.GRADLE_HOME = gradleHome;

      logger.info(`Found Gradle executable at '${candPath}'. Auto-repaired PATH with '${binDir}'.`);

      const candTest = testGradleVersion(candPath, env);
      if (candTest.success && candTest.version) {
        return {
          available: true,
          executablePath: candPath,
          version: candTest.version,
          gradleHome,
          searchedPaths,
          stdout: candTest.stdout,
          stderr: candTest.stderr,
        };
      }
    }
  }

  // Step 4: System Gradle is genuinely unavailable
  const envInfo = getExecutionEnvironmentInfo();
  let failureReason = `System Gradle executable not found on PATH or common installation locations.`;
  if (!envInfo.isDocker && process.platform === "win32") {
    failureReason += ` Note: Process is running on Windows Host (outside Docker). Gradle must be installed on Windows or service must run inside the Docker container.`;
  } else if (envInfo.isDocker) {
    failureReason += ` Container ID ${envInfo.containerId || "unknown"} is missing Gradle binary at /usr/local/bin/gradle or /opt/gradle.`;
  }

  return {
    available: false,
    searchedPaths,
    stdout: directTest.stdout,
    stderr: directTest.stderr || "Gradle CLI binary not found.",
    failureReason,
  };
}
