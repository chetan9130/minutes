import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { verifyAuth } from "./auth";
import { Id } from "./_generated/dataModel";

const validateInternalKey = (key: string) => {
  const internalKey = process.env.CONVEX_INTERNAL_KEY;
  if (!internalKey) {
    throw new Error("CONVEX_INTERNAL_KEY is not configured");
  }
  if (key !== internalKey) {
    throw new Error("Invalid internal key");
  }
};

// ----------------------------------------------------
// BUILD QUERIES & MUTATIONS (USER-FACING)
// ----------------------------------------------------

export const getBuilds = query({
  args: { 
    projectId: v.id("projects"),
    internalKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.internalKey) {
      validateInternalKey(args.internalKey);
    } else {
      const identity = await verifyAuth(ctx);
      const project = await ctx.db.get(args.projectId);
      if (!project) throw new Error("Project not found");
      if (project.ownerId !== identity.subject) throw new Error("Unauthorized");
    }

    return await ctx.db
      .query("androidBuilds")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .order("desc")
      .collect();
  },
});

export const getBuildById = query({
  args: { 
    buildId: v.id("androidBuilds"),
    internalKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.internalKey) {
      validateInternalKey(args.internalKey);
    } else {
      const identity = await verifyAuth(ctx);
      const build = await ctx.db.get(args.buildId);
      if (!build) throw new Error("Build not found");

      const project = await ctx.db.get(build.projectId);
      if (!project) throw new Error("Project not found");
      if (project.ownerId !== identity.subject) throw new Error("Unauthorized");
    }

    const build = await ctx.db.get(args.buildId);
    if (!build) throw new Error("Build not found");
    return build;
  },
});

export const requestBuild = mutation({
  args: {
    projectId: v.id("projects"),
    buildType: v.union(v.literal("debug_apk"), v.literal("release_apk"), v.literal("aab")),
  },
  handler: async (ctx, args) => {
    const identity = await verifyAuth(ctx);
    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");
    if (project.ownerId !== identity.subject) throw new Error("Unauthorized");

    const buildId = await ctx.db.insert("androidBuilds", {
      projectId: args.projectId,
      status: "queued",
      buildType: args.buildType,
      logs: "Build initialization requested...\nQueued in compilation buffer.\n",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    return buildId;
  },
});

export const cancelBuild = mutation({
  args: {
    buildId: v.id("androidBuilds"),
  },
  handler: async (ctx, args) => {
    const identity = await verifyAuth(ctx);
    const build = await ctx.db.get(args.buildId);
    if (!build) throw new Error("Build not found");

    const project = await ctx.db.get(build.projectId);
    if (!project) throw new Error("Project not found");
    if (project.ownerId !== identity.subject) throw new Error("Unauthorized");

    await ctx.db.patch(args.buildId, {
      status: "cancelled",
      error: "Cancelled by user request.",
      updatedAt: Date.now(),
    });

    return args.buildId;
  },
});

// ----------------------------------------------------
// BUILD MUTATIONS (INTERNAL - INNGEST AGENT WORKER)
// ----------------------------------------------------

export const updateBuildStatus = mutation({
  args: {
    internalKey: v.string(),
    buildId: v.id("androidBuilds"),
    status: v.union(
      v.literal("queued"),
      v.literal("building"),
      v.literal("completed"),
      v.literal("failed"),
      v.literal("cancelled")
    ),
    error: v.optional(v.string()),
    artifactUrl: v.optional(v.string()),
    storageId: v.optional(v.id("_storage")),
    duration: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    validateInternalKey(args.internalKey);

    const build = await ctx.db.get(args.buildId);
    if (!build) throw new Error("Build not found");

    const patch: Partial<typeof build> = {
      status: args.status,
      updatedAt: Date.now(),
    };

    if (args.error !== undefined) patch.error = args.error;
    if (args.storageId !== undefined) {
      patch.storageId = args.storageId;
      const realUrl = await ctx.storage.getUrl(args.storageId);
      if (realUrl) {
        patch.artifactUrl = realUrl;
      }
    }
    if (patch.artifactUrl === undefined && args.artifactUrl !== undefined) {
      patch.artifactUrl = args.artifactUrl;
    }
    if (args.duration !== undefined) patch.duration = args.duration;

    await ctx.db.patch(args.buildId, patch);

    // If completed and has artifact storageId, add to artifacts table
    const finalUrl = patch.artifactUrl || args.artifactUrl;
    if (args.status === "completed" && args.storageId && finalUrl) {
      await ctx.db.insert("androidArtifacts", {
        projectId: build.projectId,
        buildId: args.buildId,
        name: build.buildType === "aab" ? "release-app.aab" : `${build.buildType}.apk`,
        type: build.buildType === "aab" ? "aab" : "apk",
        storageId: args.storageId,
        url: finalUrl,
        createdAt: Date.now(),
      });
    }

    return args.buildId;
  },
});

export const appendBuildLogs = mutation({
  args: {
    internalKey: v.string(),
    buildId: v.id("androidBuilds"),
    logLine: v.string(),
  },
  handler: async (ctx, args) => {
    validateInternalKey(args.internalKey);

    const build = await ctx.db.get(args.buildId);
    if (!build) throw new Error("Build not found");

    const currentLogs = build.logs ?? "";
    await ctx.db.patch(args.buildId, {
      logs: currentLogs + args.logLine + "\n",
      updatedAt: Date.now(),
    });
  },
});

// ----------------------------------------------------
// TEMPLATES QUERY & SEEDING MUTATION
// ----------------------------------------------------

export const getTemplates = query({
  args: {},
  handler: async (ctx) => {
    // Return all static templates configured
    return await ctx.db.query("androidTemplates").collect();
  },
});

// Seeds the templates if database is empty
export const seedTemplates = mutation({
  args: {},
  handler: async (ctx) => {
    const existing = await ctx.db.query("androidTemplates").collect();
    if (existing.length > 0) return { count: existing.length };

    const templates = [
      {
        name: "Empty Activity",
        key: "empty_activity",
        description: "A simple single-activity template using Jetpack Compose with a basic greeting.",
        category: "Basic",
        icon: "phone_android",
      },
      {
        name: "Login Application",
        key: "login_app",
        description: "A template with a complete Login form, email/password validation, and visual home dashboard.",
        category: "Authentication",
        icon: "lock_open",
      },
      {
        name: "Firebase Authentication",
        key: "firebase_auth",
        description: "Ready-to-use template with Firebase Auth integration structure and standard screens.",
        category: "Authentication",
        icon: "cloud_done",
      },
      {
        name: "MVVM Starter Template",
        key: "mvvm_starter",
        description: "Android Architecture Components starter kit (ViewModel, Flow, Room repository, Clean Layering).",
        category: "Architecture",
        icon: "architecture",
      },
      {
        name: "Compose Components Starter",
        key: "compose_starter",
        description: "Demonstration app rendering modern Material 3 inputs, Cards, sliders, switches, and lists.",
        category: "Compose",
        icon: "category",
      },
      {
        name: "E-Commerce Gallery",
        key: "ecommerce_starter",
        description: "Product catalog list showcasing product cards, cart status bar, and detailed checkout mockup.",
        category: "Templates",
        icon: "shopping_cart",
      },
      {
        name: "Real-time Chat App",
        key: "chat_app",
        description: "Bubble chat interface with typing indicators, list of channels, and responsive text inputs.",
        category: "Templates",
        icon: "forum",
      },
      {
        name: "Social Media Feed",
        key: "social_media",
        description: "Feed layout with user profiles, posts containing images, captions, like/comment interactive mockups.",
        category: "Templates",
        icon: "photo_library",
      },
      {
        name: "ERP System Layout",
        key: "erp_app",
        description: "Business dashboard displaying inventory tracking, order logs, invoice approvals, and client grids.",
        category: "Templates",
        icon: "business_center",
      },
      {
        name: "Visual Dashboard App",
        key: "dashboard_app",
        description: "Premium dashboard application rendering grid counters, status metrics, and interactive card indicators.",
        category: "Templates",
        icon: "dashboard",
      },
    ];

    for (const temp of templates) {
      await ctx.db.insert("androidTemplates", temp);
    }

    return { count: templates.length };
  },
});

// Helper templates files seeder
export const seedProjectFiles = mutation({
  args: {
    projectId: v.id("projects"),
    templateKey: v.string(),
    packageName: v.string(),
    language: v.optional(v.union(v.literal("kotlin"), v.literal("java"))),
  },
  handler: async (ctx, args) => {
    const { projectId, templateKey, packageName } = args;
    const language = args.language ?? "kotlin";
    const useKotlin = language === "kotlin";
    const useCompose = useKotlin && templateKey !== "firebase_auth" && templateKey !== "mvvm_starter";

    // Check auth
    const identity = await verifyAuth(ctx);
    const project = await ctx.db.get(projectId);
    if (!project) throw new Error("Project not found");
    if (project.ownerId !== identity.subject) throw new Error("Unauthorized");

    // Clean existing files if any
    const existingFiles = await ctx.db
      .query("files")
      .withIndex("by_project", (q) => q.eq("projectId", projectId))
      .collect();

    for (const f of existingFiles) {
      await ctx.db.delete(f._id);
    }

    // Set configuration record
    await ctx.db.insert("androidConfigurations", {
      projectId,
      packageName,
      compileSdkVersion: 34,
      targetSdkVersion: 34,
      minSdkVersion: 24,
      useCompose,
      useKotlin,
      updatedAt: Date.now(),
    });

    // Folders creation helpers
    const folders: { [path: string]: Id<"files"> } = {};

    const getOrCreateFolder = async (pathStr: string): Promise<Id<"files">> => {
      if (folders[pathStr]) return folders[pathStr];

      const parts = pathStr.split("/");
      let parentId: Id<"files"> | undefined = undefined;
      let currentPath = "";

      for (const part of parts) {
        currentPath = currentPath ? `${currentPath}/${part}` : part;
        if (folders[currentPath]) {
          parentId = folders[currentPath];
          continue;
        }

        // Insert folder
        const folderId: Id<"files"> = await ctx.db.insert("files", {
          projectId,
          name: part,
          type: "folder",
          parentId,
          updatedAt: Date.now(),
        });
        folders[currentPath] = folderId;
        parentId = folderId;
      }

      return folders[pathStr];
    };

    // Construct package-specific java/kotlin path
    const pkgFolderParts = packageName.replace(/\./g, "/");
    const packageJavaPath = `app/src/main/java/${pkgFolderParts}`;

    // Define files by template
    const commonGradleFiles = [
      {
        path: "build.gradle.kts",
        content: `// Top-level build file where you can add configuration options common to all sub-projects/modules.
plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.jetbrains.kotlin.android) apply false
}
`,
      },
      {
        path: "settings.gradle.kts",
        content: `pluginManagement {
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

rootProject.name = "${project.name}"
include(":app")
`,
      },
      {
        path: "gradle.properties",
        content: `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
android.enableJetifier=true
kotlin.code.style=official
`,
      },
      {
        path: "gradle/libs.versions.toml",
        content: `[versions]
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
`,
      },
      {
        path: "app/build.gradle.kts",
        content: `plugins {
    alias(libs.plugins.android.application)
    ${useKotlin ? "alias(libs.plugins.jetbrains.kotlin.android)" : ""}
}

android {
    namespace = "${packageName}"
    compileSdk = 34

    defaultConfig {
        applicationId = "${packageName}"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "1.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables {
            useSupportLibrary = true
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    ${useKotlin ? `kotlinOptions {
        jvmTarget = "17"
    }` : ""}
    buildFeatures {
        compose = ${useCompose}
    }
    ${useCompose ? `composeOptions {
        kotlinCompilerExtensionVersion = "1.5.1"
    }` : ""}
    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    ${useKotlin ? `implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)` : `implementation("androidx.appcompat:appcompat:1.6.1")
    implementation("com.google.android.material:material:1.11.0")
    implementation("androidx.constraintlayout:constraintlayout:2.1.4")`}
    
    ${useCompose ? `implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)` : ""}
    
    testImplementation(libs.junit)
    androidTestImplementation(libs.androidx.junit)
    androidTestImplementation(libs.androidx.espresso.core)
    
    ${useCompose ? `androidTestImplementation(platform(libs.androidx.compose.bom))
    androidTestImplementation(libs.androidx.compose.ui.test.junit4)
    debugImplementation(libs.androidx.compose.ui.tooling)
    debugImplementation(libs.androidx.compose.ui.test.manifest)` : ""}
}
`,
      },
      {
        path: "app/src/main/AndroidManifest.xml",
        content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:label="${project.name}"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:supportsRtl="true"
        android:theme="@style/Theme.MinutesApp">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:theme="@style/Theme.MinutesApp">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.action.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>

</manifest>
`,
      },
      {
        path: "app/src/main/res/values/strings.xml",
        content: `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${project.name}</string>
    <string name="welcome_message">Welcome to Minutes Android IDE!</string>
</resources>
`,
      },
      {
        path: "app/src/main/res/values/colors.xml",
        content: `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="purple_200">#FFBB86FC</color>
    <color name="purple_500">#FF6200EE</color>
    <color name="purple_700">#FF3700B3</color>
    <color name="teal_200">#FF03DAC5</color>
    <color name="teal_700">#FF018786</color>
    <color name="black">#FF000000</color>
    <color name="white">#FFFFFFFF</color>
    <color name="ic_launcher_background">#6200EE</color>
</resources>
`,
      },
      {
        path: "app/src/main/res/values/themes.xml",
        content: `<?xml version="1.0" encoding="utf-8"?>
<resources xmlns:tools="http://schemas.tools.android.com">
    <!-- Base application theme. -->
    <style name="Theme.MinutesApp" parent="Theme.Material3.DayNight.NoActionBar">
        <!-- Customize your light theme here. -->
        <item name="colorPrimary">@color/purple_500</item>
    </style>
    
    <style name="Theme.MinutesApp.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
    </style>
</resources>
`,
      },
      {
        path: "app/src/main/res/drawable/ic_launcher_foreground.xml",
        content: `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M30,30 L45,78 L63,30 L78,78 L90,30 L78,30 L69,60 L54,30 L39,60 L30,30 Z" />
</vector>
`,
      },
      {
        path: "app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml",
        content: `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@drawable/ic_launcher_foreground"/>
</adaptive-icon>
`,
      },
      {
        path: "app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml",
        content: `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@drawable/ic_launcher_foreground"/>
</adaptive-icon>
`,
      },
    ];

    // Seed files logic depending on templateKey and language choice
    let specificFiles: { path: string; content: string }[] = [];

    if (useKotlin) {
      if (templateKey === "empty_activity") {
        specificFiles = [
          {
            path: `${packageJavaPath}/MainActivity.kt`,
            content: `package ${packageName}

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            Scaffold(modifier = Modifier.fillMaxSize()) { innerPadding ->
                Greeting(
                    name = "Minutes Android IDE",
                    modifier = Modifier.padding(innerPadding)
                )
            }
        }
    }
}

@Composable
fun Greeting(name: String, modifier: Modifier = Modifier) {
    Text(
        text = "Hello $name! Welcome to your fresh Kotlin-based Android project.",
        modifier = modifier
    )
}

@Preview(showBackground = true)
@Composable
fun GreetingPreview() {
    Greeting("Android Developer")
}
`,
          },
        ];
      } else if (templateKey === "login_app") {
        specificFiles = [
          {
            path: `${packageJavaPath}/MainActivity.kt`,
            content: `package ${packageName}

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            LoginScreen()
        }
    }
}

@Composable
fun LoginScreen() {
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var isLoggedIn by remember { mutableStateOf(false) }

    if (isLoggedIn) {
        HomeScreen(email) { isLoggedIn = false }
    } else {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(24.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text("Welcome Back", fontSize = 28.sp, style = MaterialTheme.typography.headlineLarge)
            Spacer(modifier = Modifier.height(8.dp))
            Text("Sign in to access your dashboard", color = MaterialTheme.colorScheme.secondary)
            
            Spacer(modifier = Modifier.height(32.dp))
            
            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                label = { Text("Email Address") },
                leadingIcon = { Icon(Icons.Default.Person, contentDescription = "Email") },
                modifier = Modifier.fillMaxWidth()
            )
            
            Spacer(modifier = Modifier.height(16.dp))
            
            OutlinedTextField(
                value = password,
                onValueChange = { password = it },
                label = { Text("Password") },
                leadingIcon = { Icon(Icons.Default.Lock, contentDescription = "Password") },
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                modifier = Modifier.fillMaxWidth()
            )
            
            Spacer(modifier = Modifier.height(24.dp))
            
            Button(
                onClick = { if (email.isNotEmpty() && password.length >= 6) isLoggedIn = true },
                modifier = Modifier.fillMaxWidth().height(50.dp)
            ) {
                Text("Login", fontSize = 16.sp)
            }
        }
    }
}

@Composable
fun HomeScreen(user: String, onLogout: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text("Success!", fontSize = 32.sp, color = MaterialTheme.colorScheme.primary)
        Spacer(modifier = Modifier.height(16.dp))
        Text("Logged in as $user", fontSize = 18.sp)
        Spacer(modifier = Modifier.height(32.dp))
        Button(onClick = onLogout) {
            Text("Logout")
        }
    }
}
`,
          },
        ];
      } else if (templateKey === "dashboard_app") {
        specificFiles = [
          {
            path: `${packageJavaPath}/MainActivity.kt`,
            content: `package ${packageName}

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            DashboardView()
        }
    }
}

@Composable
fun DashboardView() {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp)
    ) {
        Text(
            text = "Minutes Analytics",
            fontSize = 24.sp,
            style = MaterialTheme.typography.titleLarge,
            modifier = Modifier.padding(bottom = 16.dp)
        )
        
        Card(
            modifier = Modifier
                .fillMaxWidth()
                .height(140.dp)
                .padding(bottom = 16.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text("Total Code Deployments", fontSize = 14.sp)
                Spacer(modifier = Modifier.height(8.dp))
                Text("4,289 builds", fontSize = 32.sp, style = MaterialTheme.typography.headlineLarge)
                Spacer(modifier = Modifier.height(4.dp))
                Text("+18.4% compared to yesterday", fontSize = 12.sp, color = MaterialTheme.colorScheme.primary)
            }
        }

        LazyVerticalGrid(
            columns = GridCells.Fixed(2),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            item { StatusCard("API Status", "99.98% Active", "operational") }
            item { StatusCard("Errors Raised", "4 critical", "alert") }
            item { StatusCard("Database Size", "124.5 GB", "normal") }
            item { StatusCard("Queue Count", "0 pending", "normal") }
        }
    }
}

@Composable
fun StatusCard(title: String, value: String, status: String) {
    Card(
        modifier = Modifier.height(110.dp)
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Text(title, fontSize = 12.sp, color = MaterialTheme.colorScheme.secondary)
            Spacer(modifier = Modifier.height(12.dp))
            Text(value, fontSize = 18.sp, style = MaterialTheme.typography.titleMedium)
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = status.toUpperCase(), 
                fontSize = 10.sp, 
                color = if (status == "alert") MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary
            )
        }
    }
}
`,
          },
        ];
      } else {
        specificFiles = [
          {
            path: `${packageJavaPath}/MainActivity.kt`,
            content: `package ${packageName}

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            TemplateDefaultView("${templateKey}")
        }
    }
}

@Composable
fun TemplateDefaultView(name: String) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        verticalArrangement = Arrangement.Center
    ) {
        Text("Minutes Workspace Starter", fontSize = 24.sp, style = MaterialTheme.typography.titleLarge)
        Spacer(modifier = Modifier.height(12.dp))
        Text("Initialized template configuration: $name")
        Spacer(modifier = Modifier.height(24.dp))
        Button(onClick = { }) {
            Text("Interact")
        }
    }
}
`,
          },
        ];
      }
    } else {
      // --------------------------------------------------
      // JAVA LAYOUTS AND ACTIVITIES SEEDING
      // --------------------------------------------------
      if (templateKey === "login_app") {
        specificFiles = [
          {
            path: `app/src/main/java/${pkgFolderParts}/MainActivity.java`,
            content: `package ${packageName};

import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.Toast;
import androidx.appcompat.app.AppCompatActivity;

public class MainActivity extends AppCompatActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_login);

        final EditText emailInput = findViewById(R.id.email_input);
        final EditText passwordInput = findViewById(R.id.password_input);
        Button loginBtn = findViewById(R.id.login_btn);

        loginBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                String email = emailInput.getText().toString();
                String pass = passwordInput.getText().toString();
                if (!email.isEmpty() && pass.length() >= 6) {
                    Toast.makeText(MainActivity.this, "Welcome " + email, Toast.LENGTH_SHORT).show();
                } else {
                    Toast.makeText(MainActivity.this, "Invalid credentials", Toast.LENGTH_SHORT).show();
                }
            }
        });
    }
}
`,
          },
          {
            path: `app/src/main/res/layout/activity_login.xml`,
            content: `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="vertical"
    android:gravity="center"
    android:padding="24dp">

    <TextView
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:text="Welcome Back (Java)"
        android:textSize="28sp"
        android:textStyle="bold" />

    <EditText
        android:id="@+id/email_input"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:hint="Email Address"
        android:layout_marginTop="20dp" />

    <EditText
        android:id="@+id/password_input"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:hint="Password"
        android:inputType="textPassword"
        android:layout_marginTop="12dp" />

    <Button
        android:id="@+id/login_btn"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:text="Login"
        android:layout_marginTop="20dp" />

</LinearLayout>
`,
          }
        ];
      } else {
        // Fallback or Empty Activity template in Java
        specificFiles = [
          {
            path: `app/src/main/java/${pkgFolderParts}/MainActivity.java`,
            content: `package ${packageName};

import android.os.Bundle;
import androidx.appcompat.app.AppCompatActivity;

public class MainActivity extends AppCompatActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);
    }
}
`,
          },
          {
            path: `app/src/main/res/layout/activity_main.xml`,
            content: `<?xml version="1.0" encoding="utf-8"?>
<androidx.constraintlayout.widget.ConstraintLayout xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:app="http://schemas.android.com/apk/res-auto"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:padding="16dp">

    <TextView
        android:id="@+id/telemetryText"
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:text="Java Android Workspace Template"
        android:textSize="18sp"
        android:textStyle="bold"
        app:layout_constraintBottom_toBottomOf="parent"
        app:layout_constraintEnd_toEndOf="parent"
        app:layout_constraintStart_toStartOf="parent"
        app:layout_constraintTop_toTopOf="parent" />

    <Button
        android:id="@+id/telemetryButton"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:text="Java Button"
        android:layout_marginTop="24dp"
        app:layout_constraintTop_toBottomOf="@id/telemetryText" />

</androidx.constraintlayout.widget.ConstraintLayout>
`,
          }
        ];
      }
    }

    // Write all files
    const allFiles = [...commonGradleFiles, ...specificFiles];

    for (const file of allFiles) {
      const dirIndex = file.path.lastIndexOf("/");
      let parentId: Id<"files"> | undefined = undefined;

      if (dirIndex !== -1) {
        const dirPath = file.path.substring(0, dirIndex);
        parentId = await getOrCreateFolder(dirPath);
      }

      const fileName = dirIndex !== -1 ? file.path.substring(dirIndex + 1) : file.path;

      await ctx.db.insert("files", {
        projectId,
        name: fileName,
        type: "file",
        content: file.content,
        parentId,
        updatedAt: Date.now(),
      });
    }

    // Set import status to completed
    await ctx.db.patch(projectId, {
      importStatus: "completed",
      updatedAt: Date.now(),
    });

    return { success: true };
  },
});

export const getAndroidConfigForProject = query({
  args: {
    projectId: v.id("projects"),
  },
  handler: async (ctx, args) => {
    const identity = await verifyAuth(ctx);
    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");
    if (project.ownerId !== identity.subject) throw new Error("Unauthorized");

    return await ctx.db
      .query("androidConfigurations")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .unique();
  },
});

export const getAndroidConfig = query({
  args: {
    internalKey: v.string(),
    projectId: v.id("projects"),
  },
  handler: async (ctx, args) => {
    validateInternalKey(args.internalKey);
    return await ctx.db
      .query("androidConfigurations")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .unique();
  },
});

export const detectAndUpdateProjectType = mutation({
  args: {
    projectId: v.id("projects"),
    internalKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.internalKey) {
      validateInternalKey(args.internalKey);
    } else {
      const identity = await verifyAuth(ctx);
      const project = await ctx.db.get(args.projectId);
      if (!project) throw new Error("Project not found");
      if (project.ownerId !== identity.subject) throw new Error("Unauthorized");
    }

    const files = await ctx.db
      .query("files")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .collect();

    const androidIndicators = [
      "settings.gradle",
      "settings.gradle.kts",
      "build.gradle",
      "build.gradle.kts",
      "AndroidManifest.xml",
      "gradle.properties",
    ];

    const hasAndroidFiles = files.some((f) => androidIndicators.includes(f.name));

    if (hasAndroidFiles) {
      await ctx.db.patch(args.projectId, {
        projectType: "android",
        updatedAt: Date.now(),
      });
      return { success: true, projectType: "android" };
    }

    return { success: true, projectType: "web" };
  },
});

export const updateBuildWithAiAnalysis = mutation({
  args: {
    internalKey: v.string(),
    buildId: v.id("androidBuilds"),
    aiAnalysis: v.object({
      error: v.string(),
      cause: v.string(),
      suggestedFix: v.string(),
      modifiedFiles: v.array(v.string()),
    }),
  },
  handler: async (ctx, args) => {
    validateInternalKey(args.internalKey);

    const build = await ctx.db.get(args.buildId);
    if (!build) throw new Error("Build not found");

    await ctx.db.patch(args.buildId, {
      aiAnalysis: args.aiAnalysis,
      updatedAt: Date.now(),
    });

    return args.buildId;
  },
});

export const testQuery = query({
  args: {},
  handler: async (ctx) => {
    const projects = await ctx.db.query("projects").collect();
    const builds = await ctx.db.query("androidBuilds").collect();
    return { projects, builds };
  },
});
