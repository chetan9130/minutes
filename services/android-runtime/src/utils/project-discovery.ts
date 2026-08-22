import fs from "fs";
import path from "path";
import { logger, appendBuildLog } from "../logs";
import {
  resolveSystemGradle,
  getExecutionEnvironmentInfo,
  GradleResolutionResult,
} from "./environment-diagnostics";
import { workspaceBuildManager } from "../build-manager";
import type { AndroidBuildId, ProjectId } from "../types";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface DiscoveryResult {
  success: boolean;
  androidRoot?: string;
  gradlewPath?: string;
  hasGradlew: boolean;
  hasSettingsGradle: boolean;
  hasRootBuildGradle: boolean;
  hasAppModule: boolean;
  searchedDirectories: string[];
  detectedFiles: { [dirPath: string]: string[] };
  treeOutput: string;
  errorDetails?: string;
  suggestedFixes?: string[];
}

export interface WrapperBootstrapResult {
  success: boolean;
  gradlewPath?: string;
  filesCreated: string[];
  gradleVersion?: string;
  executableUsed?: string;
  searchedPaths?: string[];
  stdout?: string;
  stderr?: string;
  errorDetails?: string;
}

interface CandidateInfo {
  dirPath: string;
  depth: number;
  score: number;
  hasGradlew: boolean;
  gradlewPath?: string;
  hasSettingsGradle: boolean;
  hasRootBuildGradle: boolean;
  hasAppModule: boolean;
  hasWrapperProps: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const IGNORE_DIRS = new Set([
  "node_modules",
  ".git",
  ".gradle",
  "build",
  "dist",
  ".idea",
  ".next",
  ".convex",
  "out",
  ".cache",
]);

// Expected files after a successful 'gradle wrapper' invocation
const EXPECTED_WRAPPER_FILES = [
  "gradlew",
  "gradlew.bat",
  path.join("gradle", "wrapper", "gradle-wrapper.properties"),
  path.join("gradle", "wrapper", "gradle-wrapper.jar"),
];

// ─── Workspace Tree ───────────────────────────────────────────────────────────

/**
 * Renders a human-readable ASCII directory tree up to maxDepth.
 */
export function generateWorkspaceTree(dirPath: string, maxDepth = 3): string {
  if (!fs.existsSync(dirPath)) {
    return `<Directory does not exist: ${dirPath}>`;
  }

  const lines: string[] = [path.basename(dirPath) + "/"];

  function buildTree(currentDir: string, currentDepth: number, prefix: string) {
    if (currentDepth >= maxDepth) return;

    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    const validEntries = entries
      .filter((e) => !IGNORE_DIRS.has(e.name) && !e.name.startsWith("."))
      .sort((a, b) => {
        if (a.isDirectory() && !b.isDirectory()) return -1;
        if (!a.isDirectory() && b.isDirectory()) return 1;
        return a.name.localeCompare(b.name);
      });

    validEntries.forEach((entry, index) => {
      const isLast = index === validEntries.length - 1;
      const connector = isLast ? "└── " : "├── ";
      const childPrefix = isLast ? "    " : "│   ";
      const fullPath = path.join(currentDir, entry.name);

      if (entry.isDirectory()) {
        lines.push(`${prefix}${connector}${entry.name}/`);
        buildTree(fullPath, currentDepth + 1, prefix + childPrefix);
      } else {
        lines.push(`${prefix}${connector}${entry.name}`);
      }
    });
  }

  buildTree(dirPath, 0, "");
  return lines.join("\n");
}

// ─── Project Root Discovery ───────────────────────────────────────────────────

export function findAndroidProjectRoot(workspaceDir: string, maxDepth = 4): DiscoveryResult {
  const searchedDirectories: string[] = [];
  const detectedFiles: { [dirPath: string]: string[] } = {};
  const candidates: CandidateInfo[] = [];

  if (!fs.existsSync(workspaceDir)) {
    return {
      success: false,
      hasGradlew: false,
      hasSettingsGradle: false,
      hasRootBuildGradle: false,
      hasAppModule: false,
      searchedDirectories,
      detectedFiles,
      treeOutput: generateWorkspaceTree(workspaceDir, 3),
      errorDetails: `Workspace directory does not exist: ${workspaceDir}`,
      suggestedFixes: [
        "Verify that project files were extracted properly to the workspace.",
        "Ensure workspace path is valid and accessible.",
      ],
    };
  }

  function traverse(currentDir: string, currentDepth: number) {
    if (currentDepth > maxDepth) return;

    searchedDirectories.push(currentDir);

    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    const fileNames = entries.filter((e) => e.isFile()).map((e) => e.name);
    const dirNames  = entries.filter((e) => e.isDirectory()).map((e) => e.name);
    detectedFiles[currentDir] = [...fileNames, ...dirNames.map((d) => `${d}/`)];

    // -- Android indicators --
    const hasGradlewExecutable =
      fileNames.includes("gradlew") || fileNames.includes("gradlew.bat");

    const gradlewPath = fileNames.includes("gradlew")
      ? path.join(currentDir, "gradlew")
      : fileNames.includes("gradlew.bat")
      ? path.join(currentDir, "gradlew.bat")
      : undefined;

    const hasSettingsGradle =
      fileNames.includes("settings.gradle.kts") || fileNames.includes("settings.gradle");

    const hasRootBuildGradle =
      fileNames.includes("build.gradle.kts") || fileNames.includes("build.gradle");

    let hasAppModule = false;
    for (const dirName of dirNames) {
      if (IGNORE_DIRS.has(dirName)) continue;
      const subDir = path.join(currentDir, dirName);
      if (
        fs.existsSync(path.join(subDir, "build.gradle.kts")) ||
        fs.existsSync(path.join(subDir, "build.gradle"))
      ) {
        hasAppModule = true;
        break;
      }
    }

    const hasWrapperProps = fs.existsSync(
      path.join(currentDir, "gradle", "wrapper", "gradle-wrapper.properties")
    );

    // -- Score --
    let score = 0;
    if (hasGradlewExecutable) score += 10;
    if (hasSettingsGradle)    score += 8;
    if (hasWrapperProps)      score += 6;
    if (hasAppModule)         score += 6;
    if (hasRootBuildGradle)   score += 4;

    const isValidCandidate =
      hasGradlewExecutable ||
      hasSettingsGradle ||
      (hasRootBuildGradle && hasAppModule);

    if (isValidCandidate) {
      candidates.push({
        dirPath: currentDir,
        depth: currentDepth,
        score,
        hasGradlew: hasGradlewExecutable,
        gradlewPath,
        hasSettingsGradle,
        hasRootBuildGradle,
        hasAppModule,
        hasWrapperProps,
      });
    }

    for (const dirName of dirNames) {
      if (IGNORE_DIRS.has(dirName) || dirName.startsWith(".")) continue;
      traverse(path.join(currentDir, dirName), currentDepth + 1);
    }
  }

  traverse(workspaceDir, 0);

  const treeOutput = generateWorkspaceTree(workspaceDir, 3);

  if (candidates.length === 0) {
    return {
      success: false,
      hasGradlew: false,
      hasSettingsGradle: false,
      hasRootBuildGradle: false,
      hasAppModule: false,
      searchedDirectories,
      detectedFiles,
      treeOutput,
      errorDetails: `No valid Android project structure found in workspace '${workspaceDir}'.`,
      suggestedFixes: [
        "Ensure your project contains 'settings.gradle.kts' or 'settings.gradle'.",
        "Ensure your project contains an 'app/' directory with 'build.gradle.kts' or 'build.gradle'.",
        "AI-generated projects do NOT need to include gradlew — it is bootstrapped automatically.",
        "Verify project files are not nested inside an extra sub-directory.",
      ],
    };
  }

  candidates.sort((a, b) =>
    b.score !== a.score ? b.score - a.score : a.depth - b.depth
  );

  const best = candidates[0];

  return {
    success: true,
    androidRoot:       best.dirPath,
    gradlewPath:       best.gradlewPath,
    hasGradlew:        best.hasGradlew,
    hasSettingsGradle: best.hasSettingsGradle,
    hasRootBuildGradle:best.hasRootBuildGradle,
    hasAppModule:      best.hasAppModule,
    searchedDirectories,
    detectedFiles,
    treeOutput,
  };
}

// ─── Gradle Wrapper Bootstrapping ─────────────────────────────────────────────

/**
 * Bootstraps a Gradle wrapper inside an Android project root that doesn't have one.
 */
export async function bootstrapGradleWrapper(
  androidRoot: string,
  buildId: AndroidBuildId,
  env: NodeJS.ProcessEnv,
  workspaceId: ProjectId
): Promise<WrapperBootstrapResult> {

  const logLine = (msg: string) => {
    logger.info(msg);
    appendBuildLog(buildId, msg);
  };

  const envInfo = getExecutionEnvironmentInfo();

  logLine("----------------------------------------");
  logLine("⚙  Gradle Wrapper Bootstrap Initialization");
  logLine(`   Android Root: ${androidRoot}`);
  logLine(`   Runtime Env : ${envInfo.isDocker ? `Docker Container (${envInfo.containerId})` : `Host OS (${envInfo.platform} ${envInfo.arch})`}`);
  logLine(`   Process CWD : ${envInfo.cwd}`);
  logLine("----------------------------------------");

  // Step 1: System Gradle resolution & PATH auto-repair
  const gradleRes: GradleResolutionResult = resolveSystemGradle(env);

  if (!gradleRes.available || !gradleRes.version) {
    const errMsg = [
      "========================================",
      "ERROR: System Gradle Binary Unavailable",
      "========================================",
      `Failure Reason: ${gradleRes.failureReason}`,
      `Execution Runtime: ${envInfo.isDocker ? `Docker Container (${envInfo.containerId})` : `Host Environment (${envInfo.platform} ${envInfo.arch})`}`,
      `Process CWD:       ${envInfo.cwd}`,
      `Current PATH:      ${env.PATH || process.env.PATH}`,
      "",
      "Searched Locations:",
      ...gradleRes.searchedPaths.map((p) => `  - ${p}`),
      "",
      "Actionable Fix:",
      envInfo.isDocker
        ? "Rebuild the Docker image to include Gradle at /usr/local/bin/gradle or /opt/gradle."
        : "Install Gradle on the host system or run the service inside the Docker runtime container.",
      "========================================",
    ].join("\n");

    logLine(errMsg);

    return {
      success: false,
      filesCreated: [],
      errorDetails: gradleRes.failureReason,
      searchedPaths: gradleRes.searchedPaths,
      stderr: gradleRes.stderr || "System 'gradle' CLI binary not found.",
    };
  }

  logLine(`✔  System Gradle resolved: ${gradleRes.version} (${gradleRes.executablePath})`);
  const executable = gradleRes.executablePath || "gradle";
  const execCmd = `${executable} wrapper --gradle-version ${gradleRes.version} --project-cache-dir ${workspaceBuildManager.getProjectCacheDir(workspaceId)} --no-daemon`;

  logLine(`   Executing: ${execCmd}`);

  let stdoutStr = "";
  let stderrStr = "";

  try {
    logLine("Wrapper Started");
    const output = await workspaceBuildManager.runGradleCommand(workspaceId, executable, ["wrapper", "--gradle-version", gradleRes.version], {
      cwd: androidRoot,
      env,
      buildId,
      label: "Generating Gradle wrapper",
      timeoutMs: 90000,
    });
    stdoutStr = output.stdout || "";
    stderrStr = output.stderr || "";
    if (stdoutStr.trim()) {
      stdoutStr.trim().split("\n").forEach((line) => logLine(`   ${line}`));
    }
    logLine("Wrapper Finished");
    logLine("Waiting for Gradle process exit...");
    logLine("Gradle exited.");
  } catch (err: any) {
    stdoutStr = err.stdout?.toString() || "";
    stderrStr = err.stderr?.toString() || err.message || "";
    if (stderrStr.trim()) {
      logLine(`   [gradle wrapper stderr] ${stderrStr.split("\n")[0]}`);
    }
  }

  const filesCreated: string[] = [];
  const filesMissing: string[] = [];

  for (const relPath of EXPECTED_WRAPPER_FILES) {
    const fullPath = path.join(androidRoot, relPath);
    if (fs.existsSync(fullPath)) {
      filesCreated.push(relPath);
      logLine(`   ✔  Created: ${relPath}`);
    } else {
      filesMissing.push(relPath);
    }
  }

  const gradlewBatPath = path.join(androidRoot, "gradlew.bat");
  if (fs.existsSync(gradlewBatPath)) {
    filesCreated.push("gradlew.bat");
  }

  const gradlewPath = path.join(androidRoot, "gradlew");
  const wrapperSuccess = filesMissing.length === 0;

  if (!wrapperSuccess) {
    const errMsg = `Wrapper generation failed: required wrapper files were not created. Missing files: ${filesMissing.join(", ")}`;
    logLine(`ERROR: ${errMsg}`);

    return {
      success: false,
      filesCreated,
      gradleVersion: gradleRes.version,
      executableUsed: gradleRes.executablePath,
      searchedPaths: gradleRes.searchedPaths,
      stdout: stdoutStr,
      stderr: stderrStr,
      errorDetails: errMsg,
    };
  }

  if (process.platform !== "win32") {
    try {
      fs.chmodSync(gradlewPath, 0o755);
      logLine("   ✔  Applied chmod +x gradlew");
    } catch (err: any) {
      logLine(`   ⚠  chmod failed (non-fatal): ${err.message}`);
    }
  }

  logLine("✔  Gradle wrapper bootstrap complete.");
  logLine("----------------------------------------");

  return {
    success: true,
    gradlewPath,
    filesCreated,
    gradleVersion: gradleRes.version,
    executableUsed: gradleRes.executablePath,
    searchedPaths: gradleRes.searchedPaths,
    stdout: stdoutStr,
    stderr: stderrStr,
  };
}
