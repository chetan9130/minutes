"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";
import useAndroidUsb from "@/hooks/use-android-devices";
import { toast } from "sonner";
import { Play, Zap, Phone, Download, Trash2, Camera, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

type DeviceConnectionStatus = "connected" | "disconnected" | "unauthorized";
type DeviceLogLevel = "verbose" | "debug" | "info" | "warning" | "error";

type DeviceListItem = {
  _id?: string;
  deviceId: string;
  deviceName: string;
  manufacturer: string;
  model: string;
  androidVersion: string;
  connectionStatus: DeviceConnectionStatus;
  lastConnectedAt?: number;
};

type DeviceLogItem = {
  timestamp: number;
  level: DeviceLogLevel;
  tag: string;
  message: string;
};

type DeviceManagerProps = {
  projectId: Id<"projects">;
};

const validateApkBlob = async (blob: Blob) => {
  if (blob.size < 4) {
    return "APK file is empty or incomplete.";
  }

  const header = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
  const isZipBasedApk = header[0] === 0x50 && header[1] === 0x4b;
  if (!isZipBasedApk) {
    return "Selected file is not an APK archive.";
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());
  const maxScanBytes = Math.min(bytes.byteLength, 8 * 1024 * 1024);
  let text = "";
  for (let offset = 0; offset < maxScanBytes; offset += 0x8000) {
    const chunk = bytes.subarray(offset, Math.min(offset + 0x8000, maxScanBytes));
    text += String.fromCharCode(...chunk);
    if (text.includes("AndroidManifest.xml")) {
      return null;
    }
    text = text.slice(-64);
  }

  return "Selected archive does not look like an APK. AndroidManifest.xml was not found.";
};

export const DeviceManager = ({ projectId }: DeviceManagerProps) => {
  const { supported, usbDevice, rawUsbDevice, connecting, connect, disconnect, startAdbSession, startLogcat, installApk, launchApp, stopAdbSession, stopLogcat, captureScreenshot: hookCaptureScreenshot } = useAndroidUsb();
  const devices = useQuery(api.devices.getDevices, {});
  const builds = useQuery(api.android.getBuilds, { projectId });
  const androidConfig = useQuery(api.android.getAndroidConfigForProject, { projectId });
  const upsertDevice = useMutation(api.devices.upsertDevice);
  const appendLog = useMutation(api.devices.appendDeviceLog);

  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const activeDeviceId = selectedDeviceId ?? usbDevice?.deviceId;
  const getLogs = useQuery(api.devices.getDeviceLogs, { deviceId: activeDeviceId, minLevel: undefined });
  const [minLevel, setMinLevel] = useState<DeviceLogLevel>("verbose");
  const [searchQuery, setSearchQuery] = useState("");
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const [screenshotDownloadName, setScreenshotDownloadName] = useState("screenshot.png");
  const [deploying, setDeploying] = useState(false);

  useEffect(() => {
    if (usbDevice) {
      // On initial selection, upsert into Convex as unauthorized until ADB handshake occurs
      (async () => {
        try {
          await upsertDevice({
            deviceId: usbDevice.deviceId,
            deviceName: usbDevice.productName ?? "Android Device",
            manufacturer: usbDevice.manufacturerName ?? "Unknown",
            model: usbDevice.productName ?? "Unknown",
            androidVersion: "Unknown",
            connectionStatus: "unauthorized",
          });
          setSelectedDeviceId(usbDevice.deviceId);
        } catch (e) {
          console.error(e);
          toast.error("Failed to register device with backend.");
        }
      })();
    }
  }, [usbDevice, upsertDevice]);

  // When rawUsbDevice appears, attempt to start ADB session and logcat streaming
  useEffect(() => {
    let stopped = false;
    const run = async () => {
      if (!rawUsbDevice) return;
      const client = await startAdbSession();
      if (!client) return;

      // mark connected in backend
      try {
        await upsertDevice({
          deviceId: usbDevice?.deviceId ?? `${rawUsbDevice.vendorId}:${rawUsbDevice.productId}`,
          deviceName: usbDevice?.productName ?? rawUsbDevice.productName ?? "Android Device",
          manufacturer: usbDevice?.manufacturerName ?? rawUsbDevice.manufacturerName ?? "Unknown",
          model: usbDevice?.productName ?? rawUsbDevice.productName ?? "Unknown",
          androidVersion: "Unknown",
          connectionStatus: "connected",
        });
      } catch {
        // ignore
      }

      // Start logcat streaming and append to Convex
      await startLogcat(async (line: string) => {
        if (stopped) return;
        try {
          // Parse level/tag/message from typical logcat lines
          const m = line.match(/\b([VDIWE])\/?([^:]+):?\s*(.*)$/);
          let level = "info";
          let tag = "logcat";
          let message = line;
          if (m) {
            const l = m[1];
            const t = m[2]?.trim();
            const msg = m[3]?.trim();
            const map: Record<string, DeviceLogLevel> = { V: "verbose", D: "debug", I: "info", W: "warning", E: "error" };
            level = map[l] ?? "info";
            tag = t || tag;
            message = msg || message;
          }

          await appendLog({ deviceId: selectedDeviceId ?? (usbDevice?.deviceId ?? `${rawUsbDevice.vendorId}:${rawUsbDevice.productId}`), level: level as DeviceLogLevel, tag, message });
        } catch (e) {
          console.error("Failed to append log", e);
        }
      });
    };

    run();

    return () => {
      stopped = true;
      stopLogcat();
      stopAdbSession();
    };
  }, [rawUsbDevice, startAdbSession, startLogcat, upsertDevice, appendLog, usbDevice, selectedDeviceId, stopLogcat, stopAdbSession]);

  const handleConnectClick = async () => {
    await connect();
  };

  const handleDisconnect = async (deviceId?: string) => {
    if (deviceId) {
      try {
        await upsertDevice({
          deviceId,
          deviceName: "",
          manufacturer: "",
          model: "",
          androidVersion: "",
          connectionStatus: "disconnected",
        });
      } catch {
        // ignore
      }
    }
    await disconnect();
  };

  const selectApkFile = () => {
    return new Promise<File | null>((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".apk,application/vnd.android.package-archive";
      input.onchange = () => resolve(input.files?.[0] ?? null);
      input.oncancel = () => resolve(null);
      input.click();
    });
  };

  const installSelectedApk = async (file: File, launchAfterInstall: boolean) => {
    const validationError = await validateApkBlob(file);
    if (validationError) {
      toast.error(validationError);
      return false;
    }

    const client = await startAdbSession();
    if (!client) return false;

    const ok = await installApk(file);
    if (!ok) return false;

    if (launchAfterInstall && androidConfig?.packageName) {
      await launchApp(androidConfig.packageName);
    }
    return true;
  };

  const installApkClientSide = async (deviceId?: string) => {
    if (!deviceId) return toast.error("No device selected.");

    const file = await selectApkFile();
    if (!file) return;

    toast.info("Preparing APK for installation over USB.");
    try {
      const ok = await installSelectedApk(file, false);
      if (ok) toast.success("APK installed successfully.");
    } catch (e) {
      console.error(e);
      toast.error("Failed to install APK client-side.");
    }
  };

  const handleCaptureScreenshot = async (deviceId?: string) => {
    if (!deviceId) return toast.error("No device selected.");
    toast.info("Requesting screenshot via ADB (client-side).");
    try {
      const result = await hookCaptureScreenshot();
      if (!result) {
        toast.error("Screenshot not available. Ensure WebADB libs are installed and ADB session is active.");
        return;
      }

      if (result.url) {
        setScreenshotUrl(result.url);
        setScreenshotDownloadName(`screenshot-${Date.now()}.png`);
      } else if (result.blob) {
        const url = URL.createObjectURL(result.blob);
        setScreenshotUrl(url);
        setScreenshotDownloadName(`screenshot-${Date.now()}.png`);
      } else if (result instanceof Blob) {
        const url = URL.createObjectURL(result);
        setScreenshotUrl(url);
        setScreenshotDownloadName(`screenshot-${Date.now()}.png`);
      }
    } catch (e) {
      console.error(e);
      toast.error("Failed to capture screenshot.");
    }
  };

  const selectedDevice = useMemo<DeviceListItem | null>(() => {
    const fromList = (devices ?? []).find((d) => d.deviceId === selectedDeviceId);
    if (fromList) return fromList;
    if (usbDevice) {
      return {
        deviceId: usbDevice.deviceId,
        deviceName: usbDevice.productName ?? "Android Device",
        manufacturer: usbDevice.manufacturerName ?? "Unknown",
        model: usbDevice.productName ?? "Unknown",
        androidVersion: "Unknown",
        connectionStatus: "unauthorized",
      };
    }
    return null;
  }, [devices, selectedDeviceId, usbDevice]);

  const statusVariant = selectedDevice?.connectionStatus === "connected"
    ? "default"
    : selectedDevice?.connectionStatus === "unauthorized"
    ? "secondary"
    : selectedDevice?.connectionStatus === "disconnected"
    ? "outline"
    : "ghost";

  const logsList = useMemo<DeviceLogItem[]>(() => getLogs ?? [], [getLogs]);

  const filteredLogs = useMemo(() => {
    if (!logsList || logsList.length === 0) return [];
    return logsList.filter((log) => {
      const levelMatch = minLevel === "verbose" || log.level === minLevel;
      const query = searchQuery.trim().toLowerCase();
      const textMatch =
        !query ||
        log.message?.toLowerCase().includes(query) ||
        log.tag?.toLowerCase().includes(query);
      return levelMatch && textMatch;
    });
  }, [logsList, minLevel, searchQuery]);

  const latestDebugBuild = useMemo(() => {
    return builds?.find((build) => build.status === "completed" && build.buildType === "debug_apk" && build.artifactUrl);
  }, [builds]);

  const runLatestBuildOnDevice = async () => {
    if (!selectedDeviceId) {
      toast.error("Select a USB device first.");
      return;
    }
    if (!rawUsbDevice) {
      toast.error("Connect a physical device with USB debugging enabled first.");
      return;
    }
    if (!latestDebugBuild?.artifactUrl) {
      toast.error("No completed debug APK found. Build a debug APK first.");
      return;
    }
    if (!androidConfig?.packageName) {
      toast.error("Android package name is missing for this project.");
      return;
    }

    try {
      setDeploying(true);
      toast.info("Preparing USB deployment...");

      const client = await startAdbSession();
      if (!client) return;

      const response = await fetch(latestDebugBuild.artifactUrl);
      if (!response.ok) {
        throw new Error(`Could not download APK (${response.status}).`);
      }

      const blob = await response.blob();
      const validationError = await validateApkBlob(blob);
      if (validationError) {
        toast.warning("Latest build artifact is not a real APK yet. Choose a valid debug APK to run on this device.");
        const file = await selectApkFile();
        if (!file) return;
        await installSelectedApk(file, true);
        return;
      }

      const apkFile = new File([blob], "latest-debug.apk", {
        type: "application/vnd.android.package-archive",
      });

      await installSelectedApk(apkFile, true);
    } catch (e) {
      console.error(e);
      toast.error(e instanceof Error ? e.message : "Failed to run APK on device.");
    } finally {
      setDeploying(false);
    }
  };

  return (
    <div className="h-full p-4">
      <div className="grid h-full gap-4 lg:grid-cols-[320px_1fr]">
        <Card className="h-full overflow-hidden">
          <CardHeader className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Phone className="size-4" /> Devices
              </div>
              <p className="text-xs text-muted-foreground">Connect an Android device over WebUSB and manage ADB tools.</p>
            </div>
            <Button size="sm" onClick={handleConnectClick} disabled={!supported || connecting}>
              <Zap className="size-4" />
              <span>{connecting ? "Connecting..." : "Connect"}</span>
            </Button>
          </CardHeader>

          <CardContent className="flex h-full flex-col gap-4 overflow-hidden">
            {!supported && (
              <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                WebUSB isn’t available in this browser. Use a Chromium-based browser with USB support.
              </div>
            )}

            <div className="flex-1 overflow-hidden">
              <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.24em] text-muted-foreground">
                <span>Connected Devices</span>
                <span>{devices?.length ?? 0} registered</span>
              </div>

              <div className="mt-3 flex h-full flex-col gap-3 overflow-auto pr-1">
                {devices && devices.length > 0 ? (
                  devices.map((d) => {
                    const isActive = d.deviceId === selectedDeviceId;
                    return (
                      <button
                        key={d._id}
                        type="button"
                        onClick={() => setSelectedDeviceId(d.deviceId)}
                        className={`w-full rounded-3xl border px-4 py-3 text-left transition-all ${
                          isActive
                            ? "border-primary bg-primary/10"
                            : "border-border bg-background hover:border-primary/40 hover:bg-muted"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <div className="font-semibold">{d.deviceName || "Android Device"}</div>
                            <div className="mt-1 text-sm text-muted-foreground">{d.manufacturer || "Unknown"}</div>
                          </div>
                          <Badge variant={
                            d.connectionStatus === "connected"
                              ? "default"
                              : d.connectionStatus === "unauthorized"
                              ? "secondary"
                              : d.connectionStatus === "disconnected"
                              ? "outline"
                              : "ghost"
                          }>
                            {d.connectionStatus?.toUpperCase()}
                          </Badge>
                        </div>
                        <div className="mt-3 text-sm text-muted-foreground">{d.model || "Unknown model"}</div>
                      </button>
                    );
                  })
                ) : (
                  <div className="rounded-3xl border border-border bg-background p-4 text-sm text-muted-foreground">
                    No devices registered yet. Connect a device to begin.
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="flex h-full flex-col overflow-hidden">
          <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Device Details</CardTitle>
              <p className="text-xs text-muted-foreground">Inspect logs, install APKs, and capture screenshots.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={runLatestBuildOnDevice} disabled={!selectedDeviceId || !latestDebugBuild || deploying}>
                <Smartphone className="size-4" /> {deploying ? "Running..." : "Run Latest APK"}
              </Button>
              <Button size="sm" variant="outline" onClick={() => installApkClientSide(selectedDeviceId ?? undefined)} disabled={!selectedDeviceId}>
                <Download className="size-4" /> Install APK
              </Button>
              <Button size="sm" variant="outline" onClick={() => handleCaptureScreenshot(selectedDeviceId ?? undefined)} disabled={!selectedDeviceId}>
                <Camera className="size-4" /> Screenshot
              </Button>
              <Button size="sm" variant="destructive" onClick={() => handleDisconnect(selectedDeviceId ?? undefined)} disabled={!selectedDeviceId}>
                <Trash2 className="size-4" /> Disconnect
              </Button>
            </div>
          </CardHeader>

          <CardContent className="flex-1 overflow-hidden">
            {!selectedDevice ? (
              <div className="flex h-full items-center justify-center rounded-3xl border border-border bg-background p-8 text-sm text-muted-foreground">
                Select a device to view details and controls.
              </div>
            ) : (
              <div className="flex h-full flex-col gap-4 overflow-hidden">
                <div className="rounded-3xl border border-border bg-background p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="text-base font-semibold">{selectedDevice.deviceName || "Android Device"}</div>
                      <div className="mt-1 text-sm text-muted-foreground">{selectedDevice.manufacturer} - {selectedDevice.model}</div>
                    </div>
                    <Badge variant={statusVariant}>{selectedDevice.connectionStatus?.toUpperCase()}</Badge>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    <div className="rounded-2xl bg-surface-container-lowest p-3 text-sm">
                      <div className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Device ID</div>
                      <div className="mt-2 font-medium break-all">{selectedDevice.deviceId}</div>
                    </div>
                    <div className="rounded-2xl bg-surface-container-lowest p-3 text-sm">
                      <div className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Android</div>
                      <div className="mt-2 font-medium">{selectedDevice.androidVersion || "Unknown"}</div>
                    </div>
                    <div className="rounded-2xl bg-surface-container-lowest p-3 text-sm">
                      <div className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Last updated</div>
                      <div className="mt-2 font-medium">{selectedDevice.lastConnectedAt ? new Date(selectedDevice.lastConnectedAt).toLocaleString() : "-"}</div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-3 overflow-hidden">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="text-sm font-semibold">Logcat</div>
                      <div className="text-xs text-muted-foreground">Filtered by level and keyword.</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={minLevel}
                        onChange={(e) => setMinLevel(e.target.value as DeviceLogLevel)}
                        className="h-9 rounded-lg border border-input bg-transparent px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
                      >
                        <option value="verbose">VERBOSE</option>
                        <option value="debug">DEBUG</option>
                        <option value="info">INFO</option>
                        <option value="warning">WARN</option>
                        <option value="error">ERROR</option>
                      </select>
                      <Input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search logs"
                        className="max-w-sm"
                      />
                      <Button size="sm" variant="outline" onClick={async () => {
                        if (!selectedDeviceId) return toast.error("Select a device first.");
                        toast.success("Logcat refreshed.");
                      }}>
                        <Play className="size-4" /> Stream
                      </Button>
                    </div>
                  </div>

                  <div className="h-80 overflow-auto rounded-3xl border border-border bg-black p-4 text-sm font-mono text-white">
                    {filteredLogs.length > 0 ? (
                      filteredLogs.map((l, idx) => (
                        <div key={idx} className={`mb-3 ${l.level === "error" ? "text-rose-400" : l.level === "warning" ? "text-yellow-300" : "text-white"}`}>
                          <div className="text-[11px] text-muted-foreground">
                            [{new Date(l.timestamp).toLocaleTimeString()}] [{l.tag}]
                          </div>
                          <div>{l.message}</div>
                        </div>
                      ))
                    ) : (
                      <div className="text-muted-foreground">No logs yet. Start your app to see log output.</div>
                    )}
                  </div>
                </div>

                {screenshotUrl && (
                  <div className="rounded-3xl border border-border bg-background p-4">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold">Screenshot</div>
                        <div className="text-xs text-muted-foreground">Captured from the connected device.</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <a href={screenshotUrl} download={screenshotDownloadName}>
                          <Button size="sm" variant="outline">Download</Button>
                        </a>
                        <Button size="sm" variant="ghost" onClick={() => { URL.revokeObjectURL(screenshotUrl); setScreenshotUrl(null); }}>
                          Close
                        </Button>
                      </div>
                    </div>
                    {/* eslint-disable-next-line @next/next/no-img-element -- ADB screenshots use local object URLs. */}
                    <img src={screenshotUrl} alt="screenshot" className="w-full rounded-2xl border border-border bg-black object-contain" />
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default DeviceManager;
