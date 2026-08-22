import dotenv from "dotenv";
import path from "path";

dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || "3001", 10),
  androidHome: process.env.ANDROID_HOME || "/opt/android-sdk",
  convexUrl: process.env.NEXT_PUBLIC_CONVEX_URL || "https://blissful-perch-707.convex.cloud",
  convexSiteUrl: process.env.NEXT_PUBLIC_CONVEX_SITE_URL || "https://blissful-perch-707.convex.site",
  convexInternalKey: process.env.CONVEX_INTERNAL_KEY || "iloveyoumahibhai",
  workspaceDir: process.env.WORKSPACE_DIR || path.join(__dirname, "../../../workspaces"),
  emulatorPort: parseInt(process.env.EMULATOR_PORT || "5554", 10),
  adbPort: parseInt(process.env.ADB_PORT || "5037", 10),
};
