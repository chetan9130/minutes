import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { config } from "./utils/config";
import { logger, appendBuildLog } from "./logs";
import {
  findAndroidProjectRoot,
  DiscoveryResult,
} from "./utils/project-discovery";
import { validateAndRepairAndroidProject } from "./utils/project-validator";
import {
  getExecutionEnvironmentInfo,
  resolveSystemGradle,
  runWhichGradle,
} from "./utils/environment-diagnostics";
import { workspaceBuildManager } from "./build-manager";
import type { AndroidBuildId, ProjectId } from "./types";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface GradleTaskResult {
  androidRoot: string;
  gradlewPath: string;
}

// ─── Environment helpers ──────────────────────────────────────────────────────

function buildEnv(workspaceId: ProjectId): NodeJS.ProcessEnv {
  const isWin = process.platform === "win32";
  const sep = isWin ? ";" : ":";
  const defaultPaths = isWin
    ? [
        `${config.androidHome}\\cmdline-tools\\latest\\bin`,
        `${config.androidHome}\\platform-tools`,
        process.env.PATH || "",
      ]
    : [
        "/usr/local/bin",
        "/opt/gradle/bin",
        `${config.androidHome}/cmdline-tools/latest/bin`,
        `${config.androidHome}/platform-tools`,
        process.env.PATH || "",
      ];

  return {
    ...process.env,
    ANDROID_HOME: config.androidHome,
    ANDROID_SDK_ROOT: config.androidHome,
    JAVA_HOME: process.env.JAVA_HOME || (isWin ? "C:\\Program Files\\Java\\jdk-17" : "/usr/lib/jvm/java-17-openjdk-amd64"),
    GRADLE_HOME: process.env.GRADLE_HOME || (isWin ? "C:\\opt\\gradle" : "/opt/gradle"),
    GRADLE_USER_HOME: workspaceBuildManager.getGradleUserHome(workspaceId),
    PATH: defaultPaths.join(sep),
  };
}

function getProjectCacheDir(workspaceId: ProjectId): string {
  return workspaceBuildManager.getProjectCacheDir(workspaceId);
}

function getJavaVersion(env: NodeJS.ProcessEnv): string {
  try {
    const out = execSync("java -version", {
      encoding: "utf8",
      env,
      stdio: ["pipe", "pipe", "pipe"],
    });
    return out.split("\n")[0] || out.trim();
  } catch (err: any) {
    const stderr = err.stderr?.toString() || "";
    return stderr.split("\n")[0] || "OpenJDK 17 (Unavailable)";
  }
}

function getWrapperGradleVersion(gradlewPath: string): string {
  try {
    const propsPath = path.join(
      path.dirname(gradlewPath),
      "gradle",
      "wrapper",
      "gradle-wrapper.properties"
    );
    if (fs.existsSync(propsPath)) {
      const content = fs.readFileSync(propsPath, "utf8");
      const match = content.match(/distributionUrl=.*gradle-([\d.]+)-/);
      if (match) return `Gradle ${match[1]} (from wrapper properties)`;
    }
  } catch {}
  return "Gradle Wrapper Script";
}

function getInstalledBuildTools(): string {
  try {
    const btDir = path.join(config.androidHome, "build-tools");
    if (fs.existsSync(btDir)) {
      const dirs = fs.readdirSync(btDir);
      if (dirs.length > 0) return dirs[dirs.length - 1];
    }
  } catch {}
  return "34.0.0";
}

function getInstalledPlatform(): string {
  try {
    const pDir = path.join(config.androidHome, "platforms");
    if (fs.existsSync(pDir)) {
      const dirs = fs.readdirSync(pDir);
      if (dirs.length > 0) return dirs[dirs.length - 1];
    }
  } catch {}
  return "android-34";
}

// ─── Pre-build Banner & Diagnostics ──────────────────────────────────────────

function emitBuildDiagnostics(
  buildId: AndroidBuildId,
  androidRoot: string,
  gradlewPath: string,
  task: string,
  wrapperPresent: boolean,
  wrapperGenerated: boolean,
  env: NodeJS.ProcessEnv,
  workspaceId: ProjectId
) {
  const envInfo = getExecutionEnvironmentInfo();
  const javaVer = getJavaVersion(env);
  const wrapperGradleVer = getWrapperGradleVersion(gradlewPath);
  const whichGradleRes = runWhichGradle(env);
  const systemGradleRes = resolveSystemGradle(env);
  const buildToolsVer = getInstalledBuildTools();
  const platformVer = getInstalledPlatform();

  const relGradlew = path.relative(androidRoot, gradlewPath) || "./gradlew";
  const gradlewRef = relGradlew.startsWith(".") ? relGradlew : `./${relGradlew}`;
  const projectCacheDir = getProjectCacheDir(workspaceId);
  const buildCommand = `cd ${androidRoot} && ${gradlewRef} ${task} --stacktrace --project-cache-dir ${projectCacheDir} --no-daemon`;

  const banner = [
    "----------------------------------------",
    "Android Runtime Information & Diagnostics",
    "----------------------------------------",
    `Execution Runtime:     ${envInfo.isDocker ? `Docker Container (id: ${envInfo.containerId})` : `Host Environment (${envInfo.platform} ${envInfo.arch})`}`,
    `Process Working Dir:   ${envInfo.cwd}`,
    `PATH:                  ${env.PATH}`,
    `JAVA_HOME:             ${env.JAVA_HOME || "(not set)"}`,
    `GRADLE_HOME:           ${env.GRADLE_HOME || "(not set)"}`,
    `GRADLE_USER_HOME:      ${env.GRADLE_USER_HOME || "(not set)"}`,
    `Gradle Project Cache:  ${projectCacheDir}`,
    `Android SDK Location:  ${config.androidHome}`,
    `where/which gradle:    ${whichGradleRes.found ? whichGradleRes.path : whichGradleRes.output}`,
    `System Gradle Version: ${systemGradleRes.available ? systemGradleRes.version : "Not Installed"}`,
    `Java Version:          ${javaVer}`,
    `Wrapper Gradle Ver:    ${wrapperGradleVer}`,
    `Build Tools Version:   ${buildToolsVer}`,
    `Platform Version:      ${platformVer}`,
    `Android Root:          ${androidRoot}`,
    `Wrapper Present:       ${wrapperPresent ? "Yes" : "No"}`,
    `Wrapper Generated:     ${wrapperGenerated ? "Yes" : "No"}`,
    `Build Command:         ${buildCommand}`,
    "----------------------------------------",
  ].join("\n");

  logger.info(`Build pipeline starting (${buildId}):\n${banner}`);
  appendBuildLog(buildId, `${banner}\n`);
}

// ─── Main Execution ───────────────────────────────────────────────────────────

export function runGradleTask(
  workspacePath: string,
  buildId: AndroidBuildId,
  task: string,
  workspaceId: ProjectId
): Promise<GradleTaskResult> {
  return new Promise(async (resolve, reject) => {
    const env = buildEnv(workspaceId);

    // 1. Discover Android project root
    const discovery: DiscoveryResult = findAndroidProjectRoot(workspacePath);

    if (!discovery.success || !discovery.androidRoot) {
      const errorMsg = [
        "Android project root discovery failed.",
        "",
        discovery.errorDetails || "No valid Android project structure found.",
        "",
        "Workspace Tree (Depth 3):",
        discovery.treeOutput,
        "",
        "Suggested Fixes:",
        ...(discovery.suggestedFixes || []).map((f) => `  - ${f}`),
      ].join("\n");

      appendBuildLog(buildId, `ERROR: ${errorMsg}`);
      logger.error(`Project discovery failed for build ${buildId}`);
      return reject(new Error(errorMsg));
    }

    const androidRoot = discovery.androidRoot;
    const initialWrapperPresent = discovery.hasGradlew;

    await workspaceBuildManager.cleanStaleProjectLocks(workspaceId, androidRoot, buildId);

    // 2. Validate and repair Android project infrastructure (templates, version catalog, wrapper)
    const validation = await validateAndRepairAndroidProject(androidRoot, buildId, env, workspaceId);

    if (!validation.valid || !validation.gradlewPath) {
      const errorDetails = validation.errors.join("\n");
      logger.error(`Project validation failed for build ${buildId}:\n${errorDetails}`);
      return reject(new Error(`Android project validation failed:\n${errorDetails}`));
    }

    const gradlewPath = validation.gradlewPath;
    const wrapperWasGenerated = validation.repairsApplied.some((r) => r.includes("wrapper"));

    // 3. Emit detailed runtime diagnostics banner
    emitBuildDiagnostics(
      buildId,
      androidRoot,
      gradlewPath,
      task,
      initialWrapperPresent,
      wrapperWasGenerated,
      env,
      workspaceId
    );

    // 4. Execute build task ONLY using generated wrapper script
    try {
      await appendBuildLog(buildId, "Starting build...");
      await workspaceBuildManager.runGradleCommand(workspaceId, gradlewPath, [task, "--stacktrace"], {
        cwd: androidRoot,
        env,
        buildId,
        label: `Running Gradle task '${task}'`,
      });
      await appendBuildLog(buildId, "Build complete.");
      logger.info(`Gradle task '${task}' completed successfully in '${androidRoot}'.`);
      resolve({ androidRoot, gradlewPath: gradlewPath! });
    } catch (err: any) {
      const msg = `Gradle task '${task}' failed: ${err.message}`;
      logger.error(msg);
      appendBuildLog(buildId, `\nBUILD FAILED: ${msg}`);
      reject(new Error(msg));
    }
  });
}
