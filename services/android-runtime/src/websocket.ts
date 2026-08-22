import WebSocket, { Server } from "ws";
import http from "http";
import url from "url";
import { getScreenshot, injectTouch, injectSwipe, injectText, injectKeyEvent, listDevices } from "./adb";
import { rotateDevice } from "./emulator";
import { logger } from "./logs";

interface StreamSession {
  ws: WebSocket;
  deviceId: string;
  projectId: string;
  sessionId: string;
  interval?: NodeJS.Timeout;
}

const activeSessions = new Map<string, StreamSession>();

export function setupWebSocketServer(server: http.Server) {
  const wss = new Server({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    const pathname = url.parse(request.url || "").pathname;

    if (pathname === "/api/emulator/stream") {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on("connection", async (ws: WebSocket, request: http.IncomingMessage) => {
    const query = url.parse(request.url || "", true).query;
    const sessionId = query.session as string;
    const projectId = query.project as string || "unknown";

    if (!sessionId) {
      logger.warn("WebSocket connection rejected: Missing sessionId");
      ws.close(1008, "Missing sessionId");
      return;
    }

    logger.info(`WebSocket client connected for emulator session: ${sessionId}`);

    // Resolve device ID
    let deviceId = "emulator-5554";
    try {
      const devices = await listDevices();
      const emulatorDev = devices.find((d) => d.id.startsWith("emulator-"));
      if (emulatorDev) {
        deviceId = emulatorDev.id;
      }
    } catch (err) {
      logger.warn("Could not list devices to find running emulator", err);
    }

    // Terminate existing session if any
    const existing = activeSessions.get(sessionId);
    if (existing) {
      if (existing.interval) clearInterval(existing.interval);
      existing.ws.close();
    }

    const session: StreamSession = {
      ws,
      deviceId,
      projectId,
      sessionId,
    };

    activeSessions.set(sessionId, session);

    // Start screen streaming interval (approx 15 FPS -> 66ms)
    let isCapturing = false;
    session.interval = setInterval(async () => {
      if (isCapturing) return; // Prevent overlapping frame captures if adb hangs
      isCapturing = true;

      try {
        if (ws.readyState === WebSocket.OPEN) {
          const imgBuffer = await getScreenshot(deviceId);
          if (imgBuffer && imgBuffer.length > 0) {
            ws.send(imgBuffer);
          }
        }
      } catch (err) {
        // Log occasionally
      } finally {
        isCapturing = false;
      }
    }, 80); // ~12 FPS is stable and lightweight inside containers

    // Handle incoming input events from browser
    ws.on("message", async (message: string) => {
      try {
        const command = JSON.parse(message);
        
        switch (command.type) {
          case "touch":
            if (command.action === "down" || !command.action) {
              await injectTouch(deviceId, command.x, command.y);
            } else if (command.action === "swipe" || command.action === "drag") {
              await injectSwipe(deviceId, command.x1, command.y1, command.x2, command.y2, command.duration);
            }
            break;
          case "typeText":
            await injectText(deviceId, command.text);
            break;
          case "keyEvent":
            await injectKeyEvent(deviceId, command.keyCode);
            break;
          case "rotate":
            await rotateDevice(deviceId, command.landscape);
            break;
          default:
            logger.warn(`Unknown WebSocket command: ${command.type}`);
        }
      } catch (err: any) {
        logger.error(`Error parsing WebSocket input message`, err);
      }
    });

    ws.on("close", () => {
      logger.info(`WebSocket client disconnected for session: ${sessionId}`);
      if (session.interval) clearInterval(session.interval);
      activeSessions.delete(sessionId);
    });

    ws.on("error", (err) => {
      logger.error(`WebSocket session error for ${sessionId}`, err);
    });
  });
}
