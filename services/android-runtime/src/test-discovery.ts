/**
 * Automated tests for Android project discovery and bootstrapping logic.
 * Run with: npx ts-node src/test-discovery.ts
 */
import fs from "fs";
import path from "path";
import os from "os";
import { findAndroidProjectRoot } from "./utils/project-discovery";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function scaffold(
  workspaceDir: string,
  subPath: string,
  opts: { includeGradlew?: boolean; includeSettings?: boolean; includeApp?: boolean } = {}
) {
  const {
    includeGradlew  = true,
    includeSettings = true,
    includeApp      = true,
  } = opts;

  const targetDir = path.join(workspaceDir, subPath);
  fs.mkdirSync(targetDir, { recursive: true });

  if (includeGradlew) {
    fs.writeFileSync(path.join(targetDir, "gradlew"), "#!/bin/sh\necho mock\n");
    const wrapperDir = path.join(targetDir, "gradle", "wrapper");
    fs.mkdirSync(wrapperDir, { recursive: true });
    fs.writeFileSync(
      path.join(wrapperDir, "gradle-wrapper.properties"),
      "distributionUrl=https\\://services.gradle.org/distributions/gradle-8.7-bin.zip"
    );
  }

  if (includeSettings) {
    fs.writeFileSync(path.join(targetDir, "settings.gradle.kts"), `rootProject.name = "TestApp"`);
  }

  if (includeApp) {
    const appDir = path.join(targetDir, "app");
    fs.mkdirSync(appDir, { recursive: true });
    fs.writeFileSync(
      path.join(appDir, "build.gradle.kts"),
      `plugins { id("com.android.application") }`
    );
  }
}

// ─── Test runner ─────────────────────────────────────────────────────────────

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  ✔  ${name}`);
    passed++;
  } catch (e: any) {
    console.error(`  ✘  ${name}`);
    console.error(`       ${e.message}`);
    failed++;
  }
}

function expect(actual: any, expected: any, label?: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label || "Value"} mismatch:\n  expected: ${e}\n  actual:   ${a}`);
}

// ─── Run ──────────────────────────────────────────────────────────────────────

console.log("\n========================================");
console.log("Android Project Discovery — Test Suite");
console.log("========================================\n");

const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "minutes-test-"));

// ── Layout tests (with gradlew) ───────────────────────────────────────────────
console.log("Layout tests (project WITH gradlew):");

const layouts = [
  { name: "workspace/gradlew",                    sub: "." },
  { name: "workspace/android/gradlew",             sub: "android" },
  { name: "workspace/MyApp/gradlew",               sub: "MyApp" },
  { name: "workspace/projects/Android/gradlew",    sub: "projects/Android" },
  { name: "workspace/apps/mobile/gradlew",         sub: "apps/mobile" },
];

for (const layout of layouts) {
  const ws = path.join(tmpBase, "with_gradlew", layout.sub.replace(/\//g, "_"));
  fs.mkdirSync(ws, { recursive: true });
  scaffold(ws, layout.sub, { includeGradlew: true });

  test(layout.name, () => {
    const result = findAndroidProjectRoot(ws);
    expect(result.success, true, "success");
    expect(result.hasGradlew, true, "hasGradlew");
    const expectedRoot = path.normalize(path.join(ws, layout.sub));
    expect(
      path.normalize(result.androidRoot!),
      expectedRoot,
      "androidRoot"
    );
  });
}

// ── AI-project tests (WITHOUT gradlew) ───────────────────────────────────────
console.log("\nAI-generated project tests (NO gradlew — only settings + app):");

const aiLayouts = [
  { name: "workspace root — settings + app",       sub: "." },
  { name: "workspace/android — settings + app",    sub: "android" },
  { name: "workspace/MyApp — settings + app",      sub: "MyApp" },
];

for (const layout of aiLayouts) {
  const ws = path.join(tmpBase, "no_gradlew", layout.sub.replace(/\//g, "_"));
  fs.mkdirSync(ws, { recursive: true });
  scaffold(ws, layout.sub, { includeGradlew: false, includeSettings: true, includeApp: true });

  test(layout.name, () => {
    const result = findAndroidProjectRoot(ws);
    expect(result.success, true, "success");
    expect(result.hasGradlew, false, "hasGradlew");
    expect(result.hasSettingsGradle, true, "hasSettingsGradle");
    expect(result.hasAppModule, true, "hasAppModule");
    const expectedRoot = path.normalize(path.join(ws, layout.sub));
    expect(path.normalize(result.androidRoot!), expectedRoot, "androidRoot");
  });
}

// ── Edge cases ────────────────────────────────────────────────────────────────
console.log("\nEdge cases:");

test("Empty workspace → failure with tree output", () => {
  const ws = path.join(tmpBase, "empty");
  fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(path.join(ws, "README.md"), "# Just a readme");
  const result = findAndroidProjectRoot(ws);
  expect(result.success, false, "success");
  if (!result.treeOutput.includes("README.md"))
    throw new Error("treeOutput does not contain README.md");
  if (!result.suggestedFixes || result.suggestedFixes.length === 0)
    throw new Error("suggestedFixes should be non-empty");
});

test("Non-existent workspace → failure", () => {
  const result = findAndroidProjectRoot("/non/existent/path");
  expect(result.success, false, "success");
  if (!result.errorDetails?.includes("does not exist"))
    throw new Error("errorDetails should mention 'does not exist'");
});

test("settings.gradle only (no app/) → still detected as candidate", () => {
  const ws = path.join(tmpBase, "settings_only");
  fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(path.join(ws, "settings.gradle.kts"), 'rootProject.name = "X"');
  const result = findAndroidProjectRoot(ws);
  // Should succeed (settings alone is enough to identify root)
  expect(result.success, true, "success");
  expect(result.hasSettingsGradle, true, "hasSettingsGradle");
});

test("Multi-module workspace — shallowest highest-scored candidate wins", () => {
  const ws = path.join(tmpBase, "multi_module");
  // Root has settings + app (score 8+6=14)
  scaffold(ws, ".", { includeGradlew: false, includeSettings: true, includeApp: true });
  // Deep nested also has settings + app — lower score by depth
  scaffold(ws, "subprojects/extra", { includeGradlew: false, includeSettings: true, includeApp: true });
  const result = findAndroidProjectRoot(ws);
  expect(result.success, true, "success");
  // Root should win over deeper candidate
  expect(path.normalize(result.androidRoot!), path.normalize(ws), "androidRoot");
});

// ─── Summary ─────────────────────────────────────────────────────────────────

console.log("\n========================================");
console.log(`Results: ${passed} passed, ${failed} failed`);
console.log("========================================\n");

// Clean up
try { fs.rmSync(tmpBase, { recursive: true, force: true }); } catch {}

if (failed > 0) process.exit(1);
