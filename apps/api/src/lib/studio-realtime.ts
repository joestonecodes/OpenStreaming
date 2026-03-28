import type { Server } from "node:http";
import { URL } from "node:url";

import type { IncomingMessage } from "node:http";

import { WebSocketServer, type WebSocket } from "ws";

import type { AppContext } from "../types/context.js";
import { getSessionUserFromToken } from "./auth.js";
import { sha256 } from "./crypto.js";
import { getStudioSnapshot, serializeStudioSnapshot } from "./studios.js";

type StudioSocketMeta =
  | {
      studioId: string;
      type: "guest";
      participantId: string;
      socket: WebSocket;
    }
  | {
      studioId: string;
      type: "member";
      userId: string;
      socket: WebSocket;
    };

export type StudioRealtimeService = ReturnType<typeof createStudioRealtimeService>;

export function createStudioRealtimeService(context: Pick<AppContext, "config" | "prisma">) {
  const socketsByStudio = new Map<string, Set<StudioSocketMeta>>();
  const socketMeta = new WeakMap<WebSocket, StudioSocketMeta>();
  const wss = new WebSocketServer({ noServer: true });

  async function authenticateRequest(request: IncomingMessage, studioId: string): Promise<StudioSocketMeta | null> {
    const url = new URL(request.url ?? "", "http://localhost");
    const participantId = url.searchParams.get("participantId");
    const guestToken = url.searchParams.get("guestToken");

    if (participantId && guestToken) {
      const participant = await context.prisma.studioParticipant.findFirst({
        where: {
          id: participantId,
          studioId,
          accessTokenHash: sha256(guestToken)
        }
      });

      if (!participant) {
        return null;
      }

      await context.prisma.studioParticipant.update({
        where: { id: participant.id },
        data: {
          lastSeenAt: new Date()
        }
      });

      return {
        studioId,
        type: "guest",
        participantId: participant.id,
        socket: null as never
      };
    }

    const cookies = parseCookies(request.headers.cookie);
    const sessionToken = cookies[context.config.SESSION_COOKIE_NAME];

    if (!sessionToken) {
      return null;
    }

    const sessionUser = await getSessionUserFromToken(context as AppContext, sessionToken);

    if (!sessionUser) {
      return null;
    }

    const studio = await context.prisma.studio.findUnique({
      where: { id: studioId }
    });

    if (!studio) {
      return null;
    }

    const membership = await context.prisma.membership.findUnique({
      where: {
        userId_workspaceId: {
          userId: sessionUser.user.id,
          workspaceId: studio.workspaceId
        }
      }
    });

    if (!membership || membership.status !== "ACTIVE") {
      return null;
    }

    return {
      studioId,
      type: "member",
      userId: sessionUser.user.id,
      socket: null as never
    };
  }

  async function sendSnapshot(studioId: string, target?: WebSocket) {
    const studio = await getStudioSnapshot(context as AppContext, studioId);

    if (!studio) {
      return;
    }

    const payload = JSON.stringify({
      type: "studio.snapshot",
      payload: serializeStudioSnapshot(studio)
    });

    if (target) {
      if (target.readyState === target.OPEN) {
        target.send(payload);
      }
      return;
    }

    const listeners = socketsByStudio.get(studioId);

    if (!listeners?.size) {
      return;
    }

    for (const listener of listeners) {
      if (listener.socket.readyState === listener.socket.OPEN) {
        listener.socket.send(payload);
      }
    }
  }

  function attach(server: Server) {
    server.on("upgrade", async (request, socket, head) => {
      const url = new URL(request.url ?? "", "http://localhost");
      const match = url.pathname.match(/^\/ws\/studios\/([^/]+)$/);

      if (!match) {
        return;
      }

      const studioId = match[1];

      if (!studioId) {
        socket.destroy();
        return;
      }

      try {
        const meta = await authenticateRequest(request, studioId);

        if (!meta) {
          socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
          socket.destroy();
          return;
        }

        wss.handleUpgrade(request, socket, head, (websocket) => {
          const hydratedMeta = {
            ...meta,
            socket: websocket
          } satisfies StudioSocketMeta;
          socketMeta.set(websocket, hydratedMeta);
          wss.emit("connection", websocket);
        });
      } catch {
        socket.write("HTTP/1.1 500 Internal Server Error\r\n\r\n");
        socket.destroy();
      }
    });

    wss.on("connection", (websocket) => {
      const meta = socketMeta.get(websocket);

      if (!meta) {
        websocket.close();
        return;
      }

      let listeners = socketsByStudio.get(meta.studioId);

      if (!listeners) {
        listeners = new Set();
        socketsByStudio.set(meta.studioId, listeners);
      }

      listeners.add(meta);

      websocket.on("close", () => {
        const activeListeners = socketsByStudio.get(meta.studioId);
        activeListeners?.delete(meta);
        if (activeListeners && activeListeners.size === 0) {
          socketsByStudio.delete(meta.studioId);
        }
      });

      websocket.on("message", (message) => {
        if (message.toString() === "ping") {
          websocket.send(JSON.stringify({ type: "pong" }));
        }
      });

      void sendSnapshot(meta.studioId, websocket);
    });
  }

  return {
    attach,
    async broadcastStudio(studioId: string) {
      await sendSnapshot(studioId);
    }
  };
}

function parseCookies(header?: string) {
  if (!header) {
    return {} as Record<string, string>;
  }

  return header.split(";").reduce<Record<string, string>>((cookies, part) => {
    const [name, ...valueParts] = part.trim().split("=");
    if (!name) {
      return cookies;
    }

    cookies[name] = decodeURIComponent(valueParts.join("="));
    return cookies;
  }, {});
}
