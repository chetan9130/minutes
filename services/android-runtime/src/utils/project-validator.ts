import fs from "fs";
import path from "path";
import { logger, appendBuildLog } from "../logs";
import { bootstrapGradleWrapper } from "./project-discovery";
import type { AndroidBuildId, ProjectId } from "../types";

// ─── Default Templates for Auto-Repair ────────────────────────────────────────

const DEFAULT_LIBS_VERSIONS_TOML = `[versions]
agp = "8.7.0"
kotlin = "2.0.21"
coreKtx = "1.13.1"
junit = "4.13.2"
junitVersion = "1.2.1"
espressoCore = "3.6.1"
lifecycleRuntimeKtx = "2.8.6"
activityCompose = "1.9.3"
composeBom = "2024.10.00"

[libraries]
androidx-core-ktx = { group = "androidx.core", name = "core-ktx", version.ref = "coreKtx" }
junit = { group = "junit", name = "junit", version.ref = "junit" }
androidx-junit = { group = "androidx.test.ext", name = "junit", version.ref = "junitVersion" }
androidx-espresso-core = { group = "androidx.test.espresso", name = "espresso-core", version.ref = "espressoCore" }
androidx-lifecycle-runtime-ktx = { group = "androidx.lifecycle", name = "lifecycle-runtime-ktx", version.ref = "lifecycleRuntimeKtx" }
androidx-activity-compose = { group = "androidx.activity", name = "activity-compose", version.ref = "activityCompose" }
androidx-compose-bom = { group = "androidx.compose", name = "compose-bom", version.ref = "composeBom" }
androidx-compose-ui = { group = "androidx.compose.ui", name = "ui" }
androidx-compose-ui-graphics = { group = "androidx.compose.ui", name = "ui-graphics" }
androidx-compose-ui-tooling = { group = "androidx.compose.ui", name = "ui-tooling" }
androidx-compose-ui-tooling-preview = { group = "androidx.compose.ui", name = "ui-tooling-preview" }
androidx-compose-ui-test-manifest = { group = "androidx.compose.ui", name = "ui-test-manifest" }
androidx-compose-ui-test-junit4 = { group = "androidx.compose.ui", name = "ui-test-junit4" }
androidx-compose-material3 = { group = "androidx.compose.material3", name = "material3" }

[plugins]
android-application = { id = "com.android.application", version.ref = "agp" }
jetbrains-kotlin-android = { id = "org.jetbrains.kotlin.android", version.ref = "kotlin" }
`;

const DEFAULT_SETTINGS_GRADLE_KTS = `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "AndroidProject"
include(":app")
`;

const DEFAULT_ROOT_BUILD_GRADLE_KTS = `// Top-level build file where you can add configuration options common to all sub-projects/modules.
plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.jetbrains.kotlin.android) apply false
}
`;

const DEFAULT_APP_BUILD_GRADLE_KTS = `plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.jetbrains.kotlin.android)
}

android {
    namespace = "com.example.app"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.example.app"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    testImplementation(libs.junit)
    androidTestImplementation(libs.androidx.junit)
    androidTestImplementation(libs.androidx.espresso.core)
}
`;

const DEFAULT_GRADLE_PROPERTIES = `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
android.enableJetifier=true
kotlin.code.style=official
`;

const DEFAULT_ANDROID_MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application
        android:allowBackup="true"
        android:label="Android App"
        android:supportsRtl="true">
    </application>
</manifest>
`;

// ─── Interfaces ───────────────────────────────────────────────────────────────

export interface ValidationReport {
  valid: boolean;
  gradlewPath: string;
  errors: string[];
  repairsApplied: string[];
}

// ─── Core Validation & Repair Pipeline ────────────────────────────────────────

/**
 * Validates an Android project workspace, repairs any missing files/templates/catalogs,
 * generates wrapper if missing, logs required checkmarks, and returns validation status.
 */
export async function validateAndRepairAndroidProject(
  androidRoot: string,
  buildId: AndroidBuildId,
  env: NodeJS.ProcessEnv,
  workspaceId: ProjectId
): Promise<ValidationReport> {
  const logStep = (msg: string) => {
    logger.info(msg);
    appendBuildLog(buildId, msg);
  };

  const repairsApplied: string[] = [];
  const errors: string[] = [];

  // Helper to ensure file exists or write default content
  const ensureFile = (relPath: string, defaultContent: string, description: string) => {
    const fullPath = path.join(androidRoot, relPath);
    const dir = path.dirname(fullPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(fullPath) || fs.readFileSync(fullPath, "utf8").trim().length === 0) {
      fs.writeFileSync(fullPath, defaultContent, "utf8");
      repairsApplied.push(`Generated missing ${description}: ${relPath}`);
    }
  };

  // Helper to ensure directory exists
  const ensureDir = (relPath: string, description: string) => {
    const fullPath = path.join(androidRoot, relPath);
    if (!fs.existsSync(fullPath)) {
      fs.mkdirSync(fullPath, { recursive: true });
      repairsApplied.push(`Created missing directory (${description}): ${relPath}`);
    }
  };

  // 1. Template & Project Structure Auto-Repair
  const hasSettingsGradle =
    fs.existsSync(path.join(androidRoot, "settings.gradle.kts")) ||
    fs.existsSync(path.join(androidRoot, "settings.gradle"));

  if (!hasSettingsGradle) {
    ensureFile("settings.gradle.kts", DEFAULT_SETTINGS_GRADLE_KTS, "settings.gradle.kts");
  }

  const hasRootBuildGradle =
    fs.existsSync(path.join(androidRoot, "build.gradle.kts")) ||
    fs.existsSync(path.join(androidRoot, "build.gradle"));

  if (!hasRootBuildGradle) {
    ensureFile("build.gradle.kts", DEFAULT_ROOT_BUILD_GRADLE_KTS, "build.gradle.kts");
  }

  const hasAppBuildGradle =
    fs.existsSync(path.join(androidRoot, "app", "build.gradle.kts")) ||
    fs.existsSync(path.join(androidRoot, "app", "build.gradle"));

  if (!hasAppBuildGradle) {
    ensureFile("app/build.gradle.kts", DEFAULT_APP_BUILD_GRADLE_KTS, "app/build.gradle.kts");
  }

  ensureFile("gradle.properties", DEFAULT_GRADLE_PROPERTIES, "gradle.properties");
  ensureFile("app/src/main/AndroidManifest.xml", DEFAULT_ANDROID_MANIFEST, "AndroidManifest.xml");
  ensureDir("app/src/main/java", "Java/Kotlin source root");
  ensureDir("app/src/main/res", "Android resources root");

  logStep("✓ Template validated");

  // 2. Version Catalog Validation & Auto-Generation
  const buildFilesToInspect = [
    path.join(androidRoot, "build.gradle.kts"),
    path.join(androidRoot, "build.gradle"),
    path.join(androidRoot, "app", "build.gradle.kts"),
    path.join(androidRoot, "app", "build.gradle"),
  ];

  let referencesLibs = false;
  for (const bFile of buildFilesToInspect) {
    if (fs.existsSync(bFile)) {
      const content = fs.readFileSync(bFile, "utf8");
      if (content.includes("libs.") || content.includes("libs[")) {
        referencesLibs = true;
        break;
      }
    }
  }

  const catalogPath = path.join(androidRoot, "gradle", "libs.versions.toml");
  const catalogExists = fs.existsSync(catalogPath);

  // If project references `libs.` OR catalog file is missing, ensure catalog is generated
  if (referencesLibs || !catalogExists) {
    ensureFile("gradle/libs.versions.toml", DEFAULT_LIBS_VERSIONS_TOML, "Version Catalog (libs.versions.toml)");
  }

  // Ensure settings.gradle(.kts) configures dependencyResolutionManagement if version catalog is used
  const settingsKtsPath = path.join(androidRoot, "settings.gradle.kts");
  const settingsPath = path.join(androidRoot, "settings.gradle");
  const targetSettingsFile = fs.existsSync(settingsKtsPath)
    ? settingsKtsPath
    : fs.existsSync(settingsPath)
    ? settingsPath
    : settingsKtsPath;

  if (fs.existsSync(targetSettingsFile)) {
    let settingsContent = fs.readFileSync(targetSettingsFile, "utf8");
    if (!settingsContent.includes("dependencyResolutionManagement")) {
      const drmSnippet = `\ndependencyResolutionManagement {\n    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)\n    repositories {\n        google()\n        mavenCentral()\n    }\n}\n`;
      settingsContent = drmSnippet + settingsContent;
      fs.writeFileSync(targetSettingsFile, settingsContent, "utf8");
      repairsApplied.push("Configured dependencyResolutionManagement in settings.gradle");
    }
  }

  logStep("✓ Version catalog found/generated");

  // 3. Wrapper Bootstrap & Check
  const gradlewUnix = path.join(androidRoot, "gradlew");
  const gradlewBat = path.join(androidRoot, "gradlew.bat");
  const wrapperProps = path.join(androidRoot, "gradle", "wrapper", "gradle-wrapper.properties");
  const wrapperJar = path.join(androidRoot, "gradle", "wrapper", "gradle-wrapper.jar");

  const hasCompleteWrapper =
    (fs.existsSync(gradlewUnix) || fs.existsSync(gradlewBat)) &&
    fs.existsSync(wrapperProps) &&
    fs.existsSync(wrapperJar);

  let gradlewPath = fs.existsSync(gradlewUnix)
    ? gradlewUnix
    : fs.existsSync(gradlewBat)
    ? gradlewBat
    : gradlewUnix;

  if (!hasCompleteWrapper) {
    logStep("> Missing Gradle wrapper files. Triggering wrapper generation (gradle wrapper --gradle-version 8.7 --no-daemon)...");
    const bootstrapResult = await bootstrapGradleWrapper(androidRoot, buildId, env, workspaceId);

    if (!bootstrapResult.success || !bootstrapResult.gradlewPath) {
      const rawStdout = bootstrapResult.stdout?.trim() || "(none)";
      const rawStderr = bootstrapResult.stderr?.trim() || "(none)";
      const errorMsg = [
        "Gradle wrapper generation failed. Raw Gradle output follows.",
        `Failure Reason: ${bootstrapResult.errorDetails || "Failed to create gradlew scripts and wrapper binaries."}`,
        "--- Gradle Stdout ---",
        rawStdout,
        "--- Gradle Stderr ---",
        rawStderr,
      ].join("\n");

      errors.push(errorMsg);
      logStep(`ERROR: ${errorMsg}`);
      return {
        valid: false,
        gradlewPath: "",
        errors,
        repairsApplied,
      };
    }

    gradlewPath = bootstrapResult.gradlewPath;
    repairsApplied.push("Bootstrapped Gradle wrapper 8.7");
  }

  // Re-verify that gradlew, gradlew.bat, wrapper properties, and jar all exist
  const verifyWrapperFiles = [
    { p: gradlewUnix, name: "gradlew" },
    { p: gradlewBat, name: "gradlew.bat" },
    { p: wrapperProps, name: "gradle/wrapper/gradle-wrapper.properties" },
    { p: wrapperJar, name: "gradle/wrapper/gradle-wrapper.jar" },
  ];

  for (const item of verifyWrapperFiles) {
    if (!fs.existsSync(item.p)) {
      errors.push(`Required wrapper component missing: ${item.name}`);
    }
  }

  logStep("✓ Wrapper generated");

  // 4. Comprehensive Pre-Build Validator Checks (10 Items)
  const validationChecks = [
    {
      name: "settings.gradle(.kts)",
      check: () =>
        fs.existsSync(path.join(androidRoot, "settings.gradle.kts")) ||
        fs.existsSync(path.join(androidRoot, "settings.gradle")),
    },
    {
      name: "build.gradle(.kts)",
      check: () =>
        fs.existsSync(path.join(androidRoot, "build.gradle.kts")) ||
        fs.existsSync(path.join(androidRoot, "build.gradle")),
    },
    {
      name: "app/build.gradle(.kts)",
      check: () =>
        fs.existsSync(path.join(androidRoot, "app", "build.gradle.kts")) ||
        fs.existsSync(path.join(androidRoot, "app", "build.gradle")),
    },
    {
      name: "gradle.properties",
      check: () => fs.existsSync(path.join(androidRoot, "gradle.properties")),
    },
    {
      name: "gradle/libs.versions.toml",
      check: () => fs.existsSync(path.join(androidRoot, "gradle", "libs.versions.toml")),
    },
    {
      name: "gradlew",
      check: () => fs.existsSync(path.join(androidRoot, "gradlew")),
    },
    {
      name: "gradlew.bat",
      check: () => fs.existsSync(path.join(androidRoot, "gradlew.bat")),
    },
    {
      name: "gradle/wrapper/* (properties & jar)",
      check: () =>
        fs.existsSync(path.join(androidRoot, "gradle", "wrapper", "gradle-wrapper.properties")) &&
        fs.existsSync(path.join(androidRoot, "gradle", "wrapper", "gradle-wrapper.jar")),
    },
    {
      name: "AndroidManifest.xml",
      check: () => fs.existsSync(path.join(androidRoot, "app", "src", "main", "AndroidManifest.xml")),
    },
    {
      name: "app/src/main/java or app/src/main/kotlin",
      check: () =>
        fs.existsSync(path.join(androidRoot, "app", "src", "main", "java")) ||
        fs.existsSync(path.join(androidRoot, "app", "src", "main", "kotlin")),
    },
    {
      name: "app/src/main/res",
      check: () => fs.existsSync(path.join(androidRoot, "app", "src", "main", "res")),
    },
  ];

  for (const checkItem of validationChecks) {
    if (!checkItem.check()) {
      errors.push(`Project validation failed: missing ${checkItem.name} in '${androidRoot}'`);
    }
  }

  if (errors.length > 0) {
    const errorReport = [
      "========================================",
      "ERROR: Pre-Build Project Validation Failed",
      "========================================",
      ...errors.map((e) => `  - ${e}`),
      "========================================",
    ].join("\n");

    logStep(errorReport);
    return {
      valid: false,
      gradlewPath: "",
      errors,
      repairsApplied,
    };
  }

  // Ensure unix executable permissions on gradlew
  if (process.platform !== "win32" && fs.existsSync(gradlewUnix)) {
    try {
      fs.chmodSync(gradlewUnix, 0o755);
    } catch {}
  }

  logStep("✓ Gradle project validated");
  logStep("✓ Build started");

  return {
    valid: true,
    gradlewPath,
    errors: [],
    repairsApplied,
  };
}
