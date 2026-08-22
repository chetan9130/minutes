"use client";

import type { Adb, AdbNoneProtocolProcess } from "@yume-chan/adb";
import type { MaybeConsumable, ReadableStream as AdbReadableStream } from "@yume-chan/stream-extra";

type NavigatorWithUsb = Navigator & { usb?: USB };

const getBrowserUsb = (): USB | undefined => {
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

let credentialKey: Uint8Array | null = null;

const ensureAdbCredentialKey = async (): Promise<Uint8Array> => {
  if (credentialKey) return credentialKey;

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
  credentialKey = new Uint8Array(pkcs8);
  return credentialKey;
};

const createCredentialStore = async () => {
  const keyBuffer = await ensureAdbCredentialKey();

  return {
    async generateKey() {
      return { buffer: keyBuffer, name: "minutes" };
    },
    async *iterateKeys() {
      return;
    },
  };
};

export function isWebUsbSupported(): boolean {
  return !!getBrowserUsb();
}

export async function requestAdbUsbDevice(): Promise<USBDevice | undefined> {
  const usb = getBrowserUsb();
  if (!usb) {
    throw new Error("WebUSB is not supported in this browser.");
  }
  return await usb.requestDevice({ filters: [{ classCode: 0xff }] });
}

export async function connectAdbDevice(rawUsbDevice: USBDevice): Promise<Adb> {
  const usb = getBrowserUsb();
  if (!usb) {
    throw new Error("WebUSB is not supported in this browser.");
  }

  const daemonMod = await import("@yume-chan/adb-daemon-webusb");
  const adbMod = await import("@yume-chan/adb");

  const { AdbDaemonWebUsbDevice, findUsbInterface, AdbDefaultInterfaceFilter } = daemonMod;
  const { Adb, AdbDaemonTransport } = adbMod;

  if (!AdbDaemonWebUsbDevice || !findUsbInterface || !AdbDefaultInterfaceFilter || !Adb || !AdbDaemonTransport) {
    throw new Error("Web ADB modules are not available or not supported.");
  }

  const interface_ = findUsbInterface(rawUsbDevice, AdbDefaultInterfaceFilter);
  if (!interface_) {
    throw new Error("Connected USB device does not expose a valid ADB interface.");
  }

  const adbDevice = new AdbDaemonWebUsbDevice(rawUsbDevice, interface_, usb);
  const connection = await adbDevice.connect();
  const transport = await AdbDaemonTransport.authenticate({
    serial: rawUsbDevice.serialNumber || (rawUsbDevice.vendorId + ":" + rawUsbDevice.productId),
    connection,
    credentialStore: await createCredentialStore(),
  });

  return new Adb(transport);
}

export async function installApkOnDevice(client: Adb, file: Blob | File): Promise<boolean> {
  const subprocess = client.subprocess?.noneProtocol;
  if (!subprocess?.spawnWaitText) {
    throw new Error("ADB client does not support package installation.");
  }

  const apkBytes = new Uint8Array(await file.arrayBuffer());
  const sync = await client.sync();
  const remoteName = "minutes-" + (crypto.randomUUID?.() ?? Date.now()) + ".apk";
  const remotePath = "/data/local/tmp/" + remoteName;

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

    return true;
  } finally {
    await subprocess.spawnWaitText(["rm", "-f", remotePath]);
  }
}

export async function launchAppOnDevice(client: Adb, packageName: string): Promise<boolean> {
  const subprocess = client.subprocess?.noneProtocol;
  if (!subprocess?.spawnWaitText) {
    throw new Error("ADB client does not support launching apps.");
  }

  const isLaunchFailure = (output: string) => /No activities found|monkey aborted|Error|Exception/i.test(output);

  const monkeyOutput = await subprocess.spawnWaitText([
    "monkey",
    "-p",
    packageName,
    "-c",
    "android.intent.category.LAUNCHER",
    "1",
  ]);

  if (!isLaunchFailure(monkeyOutput)) {
    return true;
  }

  const resolveOutput = await subprocess.spawnWaitText(["cmd", "package", "resolve-activity", "--brief", packageName]);
  const resolvedComponent = resolveOutput
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.includes("/") && line.startsWith(packageName));

  if (resolvedComponent) {
    const startOutput = await subprocess.spawnWaitText(["am", "start", "-n", resolvedComponent]);
    if (!isLaunchFailure(startOutput)) {
      return true;
    }
  }

  const mainActivityOutput = await subprocess.spawnWaitText(["am", "start", "-n", packageName + "/.MainActivity"]);
  if (!isLaunchFailure(mainActivityOutput)) {
    return true;
  }

  const installedPackages = await subprocess.spawnWaitText(["pm", "list", "packages", packageName]);
  if (!installedPackages.includes("package:" + packageName)) {
    throw new Error("Package " + packageName + " is not installed. Build output may not be a valid APK.");
  }

  throw new Error(monkeyOutput.trim() || "Installed package has no launcher activity.");
}

export async function startLogcatProcess(client: Adb, onLine: (line: string) => void): Promise<AdbNoneProtocolProcess | null> {
  const subprocess = client.subprocess?.noneProtocol;
  if (!subprocess?.spawn) {
    throw new Error("ADB client does not support logcat streaming.");
  }

  const proc = await subprocess.spawn(["logcat", "-v", "time"]);
  const reader = proc.output.getReader();
  const decoder = new TextDecoder();

  (async () => {
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          const text = decoder.decode(value);
          const lines = text.split(/\r?\n/).filter(Boolean);
          for (const line of lines) {
            onLine(line);
          }
        }
      }
    } catch {
      // ignore read errors
    }
  })();

  return proc;
}

export async function captureScreenshotFromDevice(client: Adb): Promise<{ blob: Blob; url: string } | null> {
  const subprocess = client.subprocess?.noneProtocol;
  if (!subprocess) {
    throw new Error("ADB client does not support screenshot capture.");
  }

  let data: Uint8Array;
  if (subprocess.spawnWait) {
    const result = await subprocess.spawnWait(["screencap", "-p"]);
    data = result instanceof Uint8Array ? result : new Uint8Array(result);
  } else if (subprocess.spawn) {
    const proc = await subprocess.spawn(["screencap", "-p"]);
    const reader = proc.output.getReader();
    const chunks: Uint8Array[] = [];
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) chunks.push(value);
    }
    const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const allData = new Uint8Array(totalLength);
    let offset = 0;
    for (const chunk of chunks) {
      allData.set(chunk, offset);
      offset += chunk.length;
    }
    data = allData;
  } else {
    throw new Error("ADB client does not support screenshot capture.");
  }

  const buffer = new ArrayBuffer(data.byteLength);
  new Uint8Array(buffer).set(data);

  const blob = new Blob([buffer], { type: "image/png" });
  return { blob, url: URL.createObjectURL(blob) };
}
