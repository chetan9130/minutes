"use client";

import { useState, useCallback, useRef } from "react";
import type { Adb, AdbNoneProtocolProcess } from "@yume-chan/adb";
import type { MaybeConsumable, ReadableStream as AdbReadableStream } from "@yume-chan/stream-extra";
import { toast } from "sonner";

type ConnectedUsbDevice = {
  deviceId: string;
  productName?: string | null;
  manufacturerName?: string | null;
  serialNumber?: string | null;
};

type NavigatorWithUsb = Navigator & { usb?: USB };
type LogcatProcess = Pick<AdbNoneProtocolProcess, "kill">;

const getBrowserUsb = () => {
  if (typeof navigator === "undefined") return undefined;
  return (navigator as NavigatorWithUsb).usb;
};

const createApkReadableStream = (bytes: Uint8Array) => {
  const chunkSize = 1024 * 1024;
  let offset = 0;

  return new ReadableStream<MaybeConsumable<Uint8Array>>({
    pull(controller) {
      if (offset >= bytes.byteLength) {
        controller.close();
        return;
      }

      const end = Math.min(offset + chunkSize, bytes.byteLength);
      controller.enqueue(bytes.subarray(offset, end));
      offset = end;
    },
  }) as unknown as AdbReadableStream<MaybeConsumable<Uint8Array>>;
};

export const useAndroidUsb = () => {
  const [usbDevice, setUsbDevice] = useState<ConnectedUsbDevice | null>(null);
  const [rawUsbDevice, setRawUsbDevice] = useState<USBDevice | null>(null);
  const adbClientRef = useRef<Adb | null>(null);
  const logcatStreamRef = useRef<LogcatProcess | null>(null);
  const credentialKeyRef = useRef<Uint8Array | null>(null);
  const [supported, setSupported] = useState<boolean>(!!getBrowserUsb());
  const [connecting, setConnecting] = useState(false);

  const connect = useCallback(async () => {
    const usb = getBrowserUsb();
    if (!usb) {
      setSupported(false);
      toast.error("WebUSB is not supported in this browser. Use Chrome/Edge/Brave/Arc.");
      return;
    }

    try {
      setConnecting(true);
      // Request any device with vendor-specific class (ADB devices use class 0xff)
      const device = await usb.requestDevice({ filters: [{ classCode: 0xff }] });

      if (device) {
        // Keep raw device so WebADB transports can reuse it.
        // Let the backend handle USB open/claim/cfg selection.
        setRawUsbDevice(device as USBDevice);

        const info: ConnectedUsbDevice = {
          deviceId: device.serialNumber || `${device.vendorId}:${device.productId}`,
          productName: device.productName ?? null,
          manufacturerName: device.manufacturerName ?? null,
          serialNumber: device.serialNumber ?? null,
        };

        setUsbDevice(info);
        toast.success("USB device selected. Please accept the ADB authorization prompt on the device if shown.");
      }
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

  // WebADB: start a session using dynamic imports if available
  const startAdbSession = useCallback(async () => {
    if (adbClientRef.current) {
      return adbClientRef.current;
    }

    if (!rawUsbDevice) {
      toast.error("No raw USB device available. Connect first.");
      return null;
    }

    const ensureAdbKey = async (): Promise<Uint8Array> => {
      if (credentialKeyRef.current) {
        return credentialKeyRef.current;
      }
      const keyPair = await crypto.subtle.generateKey(
        {
          name: "RSASSA-PKCS1-v1_5",
          modulusLength: 2048,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: "SHA-256",
        },
        true,
        ["sign"],
      );
      const pkcs8 = await crypto.subtle.exportKey("pkcs8", keyPair.privateKey);
      const buffer = new Uint8Array(pkcs8);
      credentialKeyRef.current = buffer;
      return buffer;
    };

    const createCredentialStore = async () => {
      const keyBuffer = await ensureAdbKey();
      return {
        async generateKey() {
          return { buffer: keyBuffer, name: "minutes" };
        },
        async *iterateKeys() {
          // Force the public-key authenticator first. Browser sessions don't
          // have a trusted persisted ADB keyring yet, so signing before the
          // device has accepted our key can end the auth chain early.
          return;
        },
      };
    };

    try {
      const usb = getBrowserUsb();
      if (!usb) {
        setSupported(false);
        toast.error("WebUSB is not supported in this browser.");
        return null;
      }

      console.log("[ADB] Starting ADB session with rawUsbDevice:", rawUsbDevice.serialNumber);

      const daemonMod = await import("@yume-chan/adb-daemon-webusb");
      const adbMod = await import("@yume-chan/adb");

      console.log("[ADB] Imported daemon and adb modules");

      const AdbDaemonWebUsbDevice = daemonMod.AdbDaemonWebUsbDevice;
      const findUsbInterface = daemonMod.findUsbInterface;
      const AdbDefaultInterfaceFilter = daemonMod.AdbDefaultInterfaceFilter;
      const Adb = adbMod.Adb;
      const AdbDaemonTransport = adbMod.AdbDaemonTransport;

      if (!AdbDaemonWebUsbDevice || !findUsbInterface || !AdbDefaultInterfaceFilter || !Adb || !AdbDaemonTransport) {
        console.error("[ADB] Missing required modules");
        toast.error("Web ADB libraries not installed or unsupported.");
        return null;
      }

      const interface_ = findUsbInterface(rawUsbDevice, AdbDefaultInterfaceFilter);
      if (!interface_) {
        console.error("[ADB] Could not find ADB interface on USB device", rawUsbDevice);
        toast.error("Connected USB device does not expose an ADB interface.");
        return null;
      }

      console.log("[ADB] Creating WebUSB ADB device...");
      const adbDevice = new AdbDaemonWebUsbDevice(rawUsbDevice, interface_, usb);
      console.log("[ADB] Connecting ADB device...");
      const connection = await adbDevice.connect();
      console.log("[ADB] Connection created, authenticating ADB transport...");
      const transport = await AdbDaemonTransport.authenticate({
        serial: adbDevice.serial || rawUsbDevice.serialNumber || `${rawUsbDevice.vendorId}:${rawUsbDevice.productId}`,
        connection,
        credentialStore: await createCredentialStore(),
      });
      console.log("[ADB] Transport authenticated, creating Adb client...");
      const client = new Adb(transport);

      adbClientRef.current = client;
      console.log("[ADB] ADB client ready");
      toast.success("ADB session established.");
      return client;
    } catch (e: unknown) {
      console.error("ADB session error", e);
      console.error("[ADB] Full error details:", {
        message: e instanceof Error ? e.message : undefined,
        name: e instanceof Error ? e.name : undefined,
        stack: e instanceof Error ? e.stack : undefined,
      });
      toast.error(e instanceof Error ? e.message : "Failed to start ADB session.");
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

      // Prefer sync + pm install flow using yume-chan API
      if (client.sync) {
        const subprocess = client.subprocess?.noneProtocol;
        if (!subprocess?.spawnWaitText) {
          toast.error("ADB client does not support package installation.");
          return false;
        }

        const apkBytes = new Uint8Array(await file.arrayBuffer());
        const sync = await client.sync();
        const remoteName = `minutes-${crypto.randomUUID?.() ?? Date.now()}.apk`;
        const remotePath = `/data/local/tmp/${remoteName}`;

        await sync.write({ filename: remotePath, file: createApkReadableStream(apkBytes) });
        await sync.dispose();

        try {
          const remoteSizeOutput = await subprocess.spawnWaitText(["stat", "-c", "%s", remotePath]);
          const remoteSize = Number.parseInt(remoteSizeOutput.trim(), 10);
          if (Number.isFinite(remoteSize) && remoteSize !== apkBytes.byteLength) {
            throw new Error(`APK upload was incomplete (${remoteSize} of ${apkBytes.byteLength} bytes).`);
          }

          const installOutput = await subprocess.spawnWaitText(["pm", "install", "-r", "-t", remotePath]);
          if (!/\bSuccess\b/i.test(installOutput)) {
            throw new Error(installOutput.trim() || "APK installation failed on the device.");
          }
        } finally {
          await subprocess.spawnWaitText(["rm", "-f", remotePath]);
        }
        toast.success("APK installed on device.");
        return true;
      }

      toast.error("ADB client does not support install or push. Please use a supported WebADB library.");
      return false;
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

      // Use yume-chan subprocess noneProtocol.spawn to stream stdout
      if (client.subprocess?.noneProtocol?.spawn) {
        const proc = await client.subprocess.noneProtocol.spawn(["logcat", "-v", "time"]);
        logcatStreamRef.current = proc;
        const reader = proc.output.getReader();
        (async () => {
          const decoder = new TextDecoder();
          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              if (value) {
                const text = decoder.decode(value);
                const lines = text.split(/\r?\n/).filter(Boolean);
                for (const l of lines) onLine(l);
              }
            }
          } catch {
            // ignore read errors
          }
        })();
        return proc;
      }

      toast.error("ADB client does not support logcat streaming.");
      return null;
    } catch (e) {
      console.error(e);
      toast.error("Failed to start logcat.");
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

      // Prefer Adb.subprocess.noneProtocol.spawnWait to get full buffer
      if (client.subprocess?.noneProtocol?.spawnWait) {
        const result = await client.subprocess.noneProtocol.spawnWait(["screencap", "-p"]);
        // result should be a Uint8Array or ArrayBuffer
        const data = result instanceof Uint8Array ? result : new Uint8Array(result);
        const screenshotBuffer = new ArrayBuffer(data.byteLength);
        new Uint8Array(screenshotBuffer).set(data);
        const blob = new Blob([screenshotBuffer], { type: "image/png" });
        const url = URL.createObjectURL(blob);
        return { blob, url };
      }

      // Fallback: use spawn and accumulate
      if (client.subprocess?.noneProtocol?.spawn) {
        const proc = await client.subprocess.noneProtocol.spawn(["screencap", "-p"]);
        const reader = proc.output.getReader();
        const chunks: Uint8Array[] = [];
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) chunks.push(value);
        }
        const totalLength = chunks.reduce((s, c) => s + c.length, 0);
        const all = new Uint8Array(totalLength);
        let offset = 0;
        for (const c of chunks) {
          all.set(c, offset);
          offset += c.length;
        }
        const blob = new Blob([all], { type: "image/png" });
        const url = URL.createObjectURL(blob);
        return { blob, url };
      }

      toast.error("ADB client does not support screenshot capture.");
      return null;
    } catch (e) {
      console.error(e);
      toast.error("Failed to capture screenshot.");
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
