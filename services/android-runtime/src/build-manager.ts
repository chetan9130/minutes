import { ChildProcess, execFileSync, spawn } from "child_process";
import fs from "fs";
import path from "path";
import { appendBuildLog, logger } from "./logs";
import type { AndroidBuildId, ProjectId } from "./types";

export interface GradleCommandResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface BuildState {
  workspaceId: ProjectId;
  buildId: AndroidBuildId;
  projectPath: string;
  acquiredAt: number;
  gradleUserHome: string;
  projectCacheDir: string;
  activeGradleProcess?: ChildProcess;
  activeGradleCommand?: string;
}

export class BuildAlreadyRunningError extends Error {
  readonly statusCode = 409;

  constructor(workspaceId: ProjectId, diagnostics: string) {
    super(`Build already running for workspace '${workspaceId}'.\n${diagnostics}`);
    this.name = "BuildAlreadyRunningError";
  }
}

function sanitizeWorkspaceId(workspaceId: string): string {
  return workspaceId.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function defaultGradleCacheRoot(): string {
  if (process.env.GRADLE_CACHE_ROOT) return process.env.GRADLE_CACHE_ROOT;
  return process.platform === "win32" ? path.join(process.cwd(), ".gradle-cache") : "/app/.gradle-cache";
}

function workspaceGradleUserHome(workspaceId: string): string {
  return path.join(defaultGradleCacheRoot(), sanitizeWorkspaceId(workspaceId));
}

function isPidRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function listGradleProcesses(): Array<{ pid: number; command: string }> {
  try {
    if (process.platform === "win32") {
      const output = execFileSync(
        "wmic",
        ["process", "where", "caption like '%java%' or caption like '%gradle%'", "get", "ProcessId,CommandLine", "/format:csv"],
        { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
      );

      return output
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !line.includes("CommandLine"))
        .map((line) => {
          const lastComma = line.lastIndexOf(",");
          const pid = Number(line.slice(lastComma + 1));
          return { pid, command: line.slice(0, lastComma) };
        })
        .filter((p) => Number.isFinite(p.pid));
    }

    const output = execFileSync("ps", ["-eo", "pid=,args="], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });

    return output
      .split(/\r?\n/)
      .map((line) => line.trim())
      .map((line) => {
        const match = line.match(/^(\d+)\s+(.+)$/);
        return match ? { pid: Number(match[1]), command: match[2] } : undefined;
      })
      .filter((p): p is { pid: number; command: string } => {
        if (!p || p.pid === process.pid) return false;
        return /gradle|GradleWrapperMain|org\.gradle/i.test(p.command);
      });
  } catch {
    return [];
  }
}

function collectLockFiles(root: string): string[] {
  const locks: string[] = [];
  const gradleDir = path.join(root, ".gradle");
  if (!fs.existsSync(gradleDir)) return locks;

  const visit = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        visit(fullPath);
      } else if (entry.name.endsWith(".lock") || entry.name === "checksums.lock") {
        locks.push(fullPath);
      }
    }
  };

  try {
    visit(gradleDir);
  } catch (err) {
    logger.warn(`Failed to scan Gradle lock files under ${gradleDir}`, err);
  }

  return locks;
}

export class WorkspaceBuildManager {
  private readonly states = new Map<string, BuildState>();

  async acquire(workspaceId: ProjectId, buildId: AndroidBuildId, projectPath: string): Promise<BuildState> {
    if (this.states.has(workspaceId)) {
      throw new BuildAlreadyRunningError(workspaceId, this.getDiagnostics(workspaceId, projectPath));
    }

    const gradleUserHome = workspaceGradleUserHome(workspaceId);
    const projectCacheDir = path.join(gradleUserHome, "project-cache");
    fs.mkdirSync(projectCacheDir, { recursive: true });

    const state: BuildState = {
      workspaceId,
      buildId,
      projectPath,
      acquiredAt: Date.now(),
      gradleUserHome,
      projectCacheDir,
    };

    this.states.set(workspaceId, state);
    await appendBuildLog(buildId, this.formatBuildStateLog("Workspace build lock acquired", state, projectPath));
    logger.info(`[${workspaceId}] Workspace build lock acquired for build ${buildId}`);
    return state;
  }

  release(workspaceId: ProjectId): void {
    const state = this.states.get(workspaceId);
    if (!state) return;

    if (state.activeGradleProcess?.pid && isPidRunning(state.activeGradleProcess.pid)) {
      logger.warn(`[${workspaceId}] Releasing workspace lock while Gradle PID ${state.activeGradleProcess.pid} is still alive; terminating it.`);
      state.activeGradleProcess.kill("SIGTERM");
    }

    this.states.delete(workspaceId);
    logger.info(`[${workspaceId}] Workspace build lock released`);
  }

  isBuilding(workspaceId: ProjectId): boolean {
    return this.states.has(workspaceId);
  }

  getBuildQueueSize(workspaceId: ProjectId): number {
    return this.states.has(workspaceId) ? 1 : 0;
  }

  getGradleUserHome(workspaceId: ProjectId): string {
    return this.states.get(workspaceId)?.gradleUserHome || workspaceGradleUserHome(workspaceId);
  }

  getProjectCacheDir(workspaceId: ProjectId): string {
    return this.states.get(workspaceId)?.projectCacheDir || path.join(this.getGradleUserHome(workspaceId), "project-cache");
  }

  getDiagnostics(workspaceId: ProjectId, cwd?: string): string {
    const state = this.states.get(workspaceId);
    const gradleUserHome = this.getGradleUserHome(workspaceId);
    const projectCacheDir = this.getProjectCacheDir(workspaceId);
    const runningGradle = this.getMatchingGradleProcesses(workspaceId, cwd);

    return [
      "Gradle lock diagnostics:",
      `  Workspace ID:       ${workspaceId}`,
      `  Gradle PID:         ${state?.activeGradleProcess?.pid || "none"}`,
      `  Running Gradle PIDs:${runningGradle.length ? ` ${runningGradle.map((p) => p.pid).join(", ")}` : " none"}`,
      `  Command:            ${state?.activeGradleCommand || "none"}`,
      `  GRADLE_USER_HOME:   ${gradleUserHome}`,
      `  Project cache dir:  ${projectCacheDir}`,
      `  Current Working Dir:${cwd || state?.projectPath || process.cwd()}`,
      `  Build Queue Size:   ${this.getBuildQueueSize(workspaceId)}`,
    ].join("\n");
  }

  async runGradleCommand(
    workspaceId: ProjectId,
    executable: string,
    args: string[],
    options: {
      cwd: string;
      env: NodeJS.ProcessEnv;
      buildId: AndroidBuildId;
      label: string;
      timeoutMs?: number;
    }
  ): Promise<GradleCommandResult> {
    const state = this.states.get(workspaceId);
    if (!state) {
      throw new Error(`Workspace '${workspaceId}' build lock was not acquired before running Gradle.`);
    }

    if (state.activeGradleProcess?.pid && isPidRunning(state.activeGradleProcess.pid)) {
      throw new Error(`Refusing to start Gradle: PID ${state.activeGradleProcess.pid} is already active.\n${this.getDiagnostics(workspaceId, options.cwd)}`);
    }

    const running = this.getMatchingGradleProcesses(workspaceId, options.cwd);
    if (running.length > 0) {
      throw new BuildAlreadyRunningError(workspaceId, this.getDiagnostics(workspaceId, options.cwd));
    }

    await this.cleanStaleProjectLocks(workspaceId, options.cwd, options.buildId);

    const gradleArgs = [
      ...args,
      "--project-cache-dir",
      state.projectCacheDir,
      ...(args.includes("--no-daemon") ? [] : ["--no-daemon"]),
    ];
    const command = `${executable} ${gradleArgs.join(" ")}`;
    const env = {
      ...options.env,
      GRADLE_USER_HOME: state.gradleUserHome,
    };

    fs.mkdirSync(state.projectCacheDir, { recursive: true });
    await appendBuildLog(options.buildId, this.formatBuildStateLog(options.label, state, options.cwd, command));
    logger.info(`[${workspaceId}] ${options.label}: ${command}`);

    return new Promise((resolve, reject) => {
      const child = spawn(executable, gradleArgs, {
        cwd: options.cwd,
        env,
        shell: process.platform === "win32",
      });

      state.activeGradleProcess = child;
      state.activeGradleCommand = command;

      let stdout = "";
      let stderr = "";
      let finished = false;

      const timeout = options.timeoutMs
        ? setTimeout(() => {
            if (!finished) {
              appendBuildLog(options.buildId, `ERROR: Gradle timed out after ${options.timeoutMs}ms`);
              child.kill("SIGTERM");
            }
          }, options.timeoutMs)
        : undefined;

      child.stdout?.on("data", (data: Buffer) => {
        const text = data.toString();
        stdout += text;
        text.split(/\r?\n/).filter(Boolean).forEach((line) => appendBuildLog(options.buildId, line));
      });

      child.stderr?.on("data", (data: Buffer) => {
        const text = data.toString();
        stderr += text;
        text.split(/\r?\n/).filter(Boolean).forEach((line) => appendBuildLog(options.buildId, `[GRADLE] ${line}`));
      });

      child.on("error", (err) => {
        finished = true;
        if (timeout) clearTimeout(timeout);
        state.activeGradleProcess = undefined;
        state.activeGradleCommand = undefined;
        reject(err);
      });

      child.on("close", (code) => {
        finished = true;
        if (timeout) clearTimeout(timeout);
        state.activeGradleProcess = undefined;
        state.activeGradleCommand = undefined;

        const exitCode = code ?? 1;
        if (exitCode === 0) {
          resolve({ stdout, stderr, exitCode });
        } else {
          const diagnostics = /lock|checksums/i.test(stdout + stderr) ? `\n${this.getDiagnostics(workspaceId, options.cwd)}` : "";
          const error = new Error(`Gradle command failed with exit code ${exitCode}.${diagnostics}`);
          Object.assign(error, { stdout, stderr, exitCode });
          reject(error);
        }
      });
    });
  }

  async cleanStaleProjectLocks(workspaceId: ProjectId, androidRoot: string, buildId: AndroidBuildId): Promise<void> {
    const state = this.states.get(workspaceId);
    const running = this.getMatchingGradleProcesses(workspaceId, androidRoot);
    if (state?.activeGradleProcess || running.length > 0) {
      await appendBuildLog(buildId, `> Skipping stale Gradle lock cleanup because Gradle is active.\n${this.getDiagnostics(workspaceId, androidRoot)}`);
      return;
    }

    const locks = collectLockFiles(androidRoot);
    for (const lockPath of locks) {
      try {
        fs.rmSync(lockPath, { force: true });
        logger.info(`[${workspaceId}] Removed stale Gradle lock: ${lockPath}`);
      } catch (err) {
        logger.warn(`[${workspaceId}] Failed to remove stale Gradle lock: ${lockPath}`, err);
      }
    }

    if (locks.length > 0) {
      await appendBuildLog(buildId, `> Removed ${locks.length} stale Gradle lock file(s).`);
    }
  }

  async terminateOrphanedGradleProcesses(workspaceId: ProjectId, projectPath: string, buildId: AndroidBuildId): Promise<void> {
    const orphaned = this.getMatchingGradleProcesses(workspaceId, projectPath);
    for (const procInfo of orphaned) {
      try {
        process.kill(procInfo.pid, "SIGTERM");
        await appendBuildLog(buildId, `> Terminated orphaned Gradle process ${procInfo.pid}.`);
      } catch (err) {
        logger.warn(`[${workspaceId}] Failed to terminate orphaned Gradle process ${procInfo.pid}`, err);
      }
    }
  }

  async cancelActiveBuild(workspaceId: ProjectId): Promise<boolean> {
    const state = this.states.get(workspaceId);
    if (!state?.activeGradleProcess) return false;
    state.activeGradleProcess.kill("SIGTERM");
    return true;
  }

  private formatBuildStateLog(label: string, state: BuildState, cwd: string, command?: string): string {
    return [
      `> ${label}`,
      `Workspace ID: ${state.workspaceId}`,
      `Gradle PID: ${state.activeGradleProcess?.pid || "pending"}`,
      `Command: ${command || state.activeGradleCommand || "none"}`,
      `GRADLE_USER_HOME: ${state.gradleUserHome}`,
      `Current Working Directory: ${cwd}`,
      `Build Queue Size: ${this.getBuildQueueSize(state.workspaceId)}`,
    ].join("\n");
  }

  private getMatchingGradleProcesses(workspaceId: ProjectId, cwd?: string): Array<{ pid: number; command: string }> {
    const gradleUserHome = this.getGradleUserHome(workspaceId);
    const state = this.states.get(workspaceId);
    const needlePaths = [cwd, state?.projectPath, gradleUserHome, this.getProjectCacheDir(workspaceId)]
      .filter((value): value is string => Boolean(value))
      .map((value) => path.resolve(value).replace(/\\/g, "/"));

    return listGradleProcesses().filter((procInfo) => {
      const command = procInfo.command.replace(/\\/g, "/");
      return needlePaths.some((needle) => command.includes(needle));
    });
  }
}

export const workspaceBuildManager = new WorkspaceBuildManager();
