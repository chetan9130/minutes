"use client";

import { useState, useCallback, useRef } from "react";
import type { Adb, AdbNoneProtocolProcess } from "@yume-chan/adb";
import { toast } from "sonner";
import {
  requestAdbUsbDevice,
  connectAdbDevice,
  installApkOnDevice,
  launchAppOnDevice,
  startLogcatProcess,
  captureScreenshotFromDevice,
  isWebUsbSupported,
} from "@/lib/webadb";

type ConnectedUsbDevice = {
  deviceId: string;
  productName?: string | null;
  manufacturerName?: string | null;
  serialNumber?: string | null;
};

type LogcatProcess = Pick<AdbNoneProtocolProcess, "kill">;

export const useAndroidUsb = () => {
  const [usbDevice, setUsbDevice] = useState<ConnectedUsbDevice | null>(null);
  const [rawUsbDevice, setRawUsbDevice] = useState<USBDevice | null>(null);
  const adbClientRef = useRef<Adb | null>(null);
  const logcatStreamRef = useRef<LogcatProcess | null>(null);
  const [supported, setSupported] = useState<boolean>(isWebUsbSupported());
  const [connecting, setConnecting] = useState(false);

  const connect = useCallback(async () => {
    try {
      setConnecting(true);
      const device = await requestAdbUsbDevice();
      if (!device) {
        toast.info("USB device selection canceled.");
        return;
      }

      setRawUsbDevice(device);
      const info: ConnectedUsbDevice = {
        deviceId: device.serialNumber || `${device.vendorId}:${device.productId}`,
        productName: device.productName ?? null,
        manufacturerName: device.manufacturerName ?? null,
        serialNumber: device.serialNumber ?? null,
      };

      setUsbDevice(info);
      toast.success("USB device selected. Please accept the ADB authorization prompt on the device if shown.");
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "NotFoundError") {
        console.debug("USB connect canceled or no device selected.", err);
        toast.error("USB device selection canceled.");
      } else {
        console.error("USB connect error", err);
        toast.error(err instanceof Error ? err.message : "Failed to connect to USB device.");
      }
    } finally {
      setConnecting(false);
    }
  }, []);

  const disconnect = useCallback(async () => {
    try {
      // Close any adb client and clear state
      if (adbClientRef.current) {
        try {
          await adbClientRef.current.close?.();
        } catch {
          // ignore
        }
        adbClientRef.current = null;
      }
      logcatStreamRef.current = null;
      setRawUsbDevice(null);
      setUsbDevice(null);
      toast.info("Device disconnected. USB permission revoked for session.");
    } catch (e) {
      console.error(e);
    }
  }, []);

  const startAdbSession = useCallback(async () => {
    if (adbClientRef.current) {
      return adbClientRef.current;
    }

    if (!rawUsbDevice) {
      toast.error("No raw USB device available. Connect first.");
      return null;
    }

    try {
      const client = await connectAdbDevice(rawUsbDevice);
      adbClientRef.current = client;
      toast.success("ADB session established.");
      return client;
    } catch (err: unknown) {
      console.error("ADB session error", err);
      toast.error(err instanceof Error ? err.message : "Failed to start ADB session.");
      return null;
    }
  }, [rawUsbDevice]);

  const stopAdbSession = useCallback(async () => {
    if (adbClientRef.current) {
      try {
        await adbClientRef.current.close?.();
      } catch {
        // ignore
      }
    }
    adbClientRef.current = null;
  }, []);

  const installApk = useCallback(async (file: File) => {
    if (!adbClientRef.current) {
      toast.error("ADB session not started.");
      return false;
    }

    try {
      const client = adbClientRef.current;
      const result = await installApkOnDevice(client, file);
      if (result) {
        toast.success("APK installed on device.");
      }
      return result;
    } catch (e: unknown) {
      console.warn("APK installation failed", e);
      toast.error(e instanceof Error ? e.message : "APK installation failed.");
      return false;
    }
  }, []);

  const launchApp = useCallback(async (packageName: string) => {
    if (!adbClientRef.current) {
      toast.error("ADB session not started.");
      return false;
    }

    try {
      const client = adbClientRef.current;
      if (!client.subprocess?.noneProtocol?.spawnWaitText) {
        toast.error("ADB client does not support launching apps.");
        return false;
      }

      const isLaunchFailure = (output: string) => /No activities found|monkey aborted|Error|Exception/i.test(output);

      const monkeyOutput = await client.subprocess.noneProtocol.spawnWaitText([
        "monkey",
        "-p",
        packageName,
        "-c",
        "android.intent.category.LAUNCHER",
        "1",
      ]);

      if (!isLaunchFailure(monkeyOutput)) {
        toast.success("App launched on device.");
        return true;
      }

      const resolveOutput = await client.subprocess.noneProtocol.spawnWaitText(["cmd", "package", "resolve-activity", "--brief", packageName]);
      const resolvedComponent = resolveOutput
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.includes("/") && line.startsWith(packageName));

      if (resolvedComponent) {
        const startOutput = await client.subprocess.noneProtocol.spawnWaitText(["am", "start", "-n", resolvedComponent]);
        if (!isLaunchFailure(startOutput)) {
          toast.success("App launched on device.");
          return true;
        }
      }

      const mainActivityOutput = await client.subprocess.noneProtocol.spawnWaitText(["am", "start", "-n", `${packageName}/.MainActivity`]);
      if (!isLaunchFailure(mainActivityOutput)) {
        toast.success("App launched on device.");
        return true;
      }

      const installedPackages = await client.subprocess.noneProtocol.spawnWaitText(["pm", "list", "packages", packageName]);
      if (!installedPackages.includes(`package:${packageName}`)) {
        throw new Error(`Package ${packageName} is not installed. Build output may not be a valid APK.`);
      }

      throw new Error(monkeyOutput.trim() || "Installed package has no launcher activity.");
    } catch (e: unknown) {
      console.error(e);
      toast.error(e instanceof Error ? e.message : "Failed to launch app on device.");
      return false;
    }
  }, []);

  const startLogcat = useCallback(async (onLine: (line: string) => void) => {
    if (!adbClientRef.current) {
      toast.error("ADB session not started.");
      return null;
    }
    try {
      const client = adbClientRef.current;
      const proc = await startLogcatProcess(client, onLine);
      logcatStreamRef.current = proc;
      return proc;
    } catch (e) {
      console.error(e);
      toast.error(e instanceof Error ? e.message : "Failed to start logcat.");
      return null;
    }
  }, []);

  const stopLogcat = useCallback(async () => {
    try {
      await logcatStreamRef.current?.kill?.();
    } catch {
      // ignore
    }
    logcatStreamRef.current = null;
  }, []);

  const captureScreenshot = useCallback(async () => {
    if (!adbClientRef.current) {
      toast.error("ADB session not started.");
      return null;
    }

    try {
      const client = adbClientRef.current;
      return await captureScreenshotFromDevice(client);
    } catch (e) {
      console.error(e);
      toast.error(e instanceof Error ? e.message : "Failed to capture screenshot.");
      return null;
    }
  }, []);

  return {
    supported,
    usbDevice,
    rawUsbDevice,
    connecting,
    connect,
    disconnect,
    startAdbSession,
    stopAdbSession,
    installApk,
    launchApp,
    startLogcat,
    stopLogcat,
    captureScreenshot,
  };
};

export default useAndroidUsb;
