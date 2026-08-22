import { listDevices, getDeviceInfo, runShellCommand, runAdbCommand } from "./adb";
import { logger } from "./logs";
import { ConvexHttpClient } from "convex/browser";
import { config } from "./utils/config";

const client = new ConvexHttpClient(config.convexUrl);

export interface DeviceSpecs {
  deviceId: string;
  deviceName: string;
  manufacturer: string;
  model: string;
  androidVersion: string;
  apiLevel: number;
  connectionStatus: "connected" | "disconnected" | "unauthorized";
  battery?: number;
  cpu?: string;
  ram?: string;
  storage?: string;
  resolution?: string;
}

export async function getDeviceSpecs(deviceId: string): Promise<DeviceSpecs | null> {
  try {
    const info = await getDeviceInfo(deviceId);
    if (!info) return null;

    // Fetch Battery Level
    let batteryLevel = 100;
    try {
      const batteryOutput = await runShellCommand(deviceId, "dumpsys battery");
      const match = batteryOutput.match(/level:\s+(\d+)/);
      if (match) {
        batteryLevel = parseInt(match[1], 10);
      }
    } catch {
      // Ignore
    }

    // Fetch RAM specs
    let ramSpec = "2.0 GB";
    try {
      const memOutput = await runShellCommand(deviceId, "cat /proc/meminfo");
      const match = memOutput.match(/MemTotal:\s+(\d+)\s+kB/);
      if (match) {
        const totalKb = parseInt(match[1], 10);
        ramSpec = `${Math.round(totalKb / 1024 / 1024 * 10) / 10} GB`;
      }
    } catch {
      // Ignore
    }

    // Fetch Disk Storage specs
    let storageSpec = "16 GB";
    try {
      const dfOutput = await runShellCommand(deviceId, "df -h /data");
      const lines = dfOutput.split("\n");
      if (lines.length > 1) {
        const parts = lines[1].trim().split(/\s+/);
        if (parts.length >= 2) {
          // df output usually has Size, Used, Free columns. Let's extract Size
          storageSpec = parts[1];
        }
      }
    } catch {
      // Ignore
    }

    return {
      ...info,
      connectionStatus: info.status as any,
      battery: batteryLevel,
      ram: ramSpec,
      storage: storageSpec,
    };
  } catch (err) {
    logger.error(`Failed to get full specs for device ${deviceId}`, err);
    return null;
  }
}

export async function syncConnectedDevicesWithConvex(userId: string): Promise<void> {
  logger.info(`Syncing devices for user ${userId}...`);
  try {
    const devices = await listDevices();
    for (const dev of devices) {
      const specs = await getDeviceSpecs(dev.id);
      if (specs) {
        // Upsert to Convex
        await client.mutation("devices:upsertDevice" as any, {
          deviceId: specs.deviceId,
          deviceName: specs.deviceName,
          manufacturer: specs.manufacturer,
          model: specs.model,
          androidVersion: specs.androidVersion,
          connectionStatus: specs.connectionStatus,
        });
      }
    }
  } catch (err) {
    logger.error(`Failed to sync devices for user ${userId}`, err);
  }
}
