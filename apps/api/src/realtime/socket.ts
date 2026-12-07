import type { Server as HttpServer } from "node:http";
import { AssignmentRequestStatus, getPrismaClient } from "@campus-os/database";
import { Server, type Socket } from "socket.io";
import { env } from "../config/env.js";
import {
  hasCollegeAccess,
  resolveAuthenticatedSessionFromToken,
  type AuthContext,
} from "../middleware/auth.js";
import { logger } from "../utils/logger.js";

interface SocketData {
  auth: AuthContext;
  joinedConversations: Set<string>;
  activeConversationId: string | null;
}

type TypedSocket = Socket<
  Record<string, never>,
  Record<string, never>,
  Record<string, never>,
  SocketData
>;
type TypedServer = Server<
  Record<string, never>,
  Record<string, never>,
  Record<string, never>,
  SocketData
>;

let ioServer: TypedServer | null = null;
const userSocketIds = new Map<string, Set<string>>();
const userActiveConversations = new Map<string, Map<string, number>>();

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) {
    return result;
  }

  for (const part of cookieHeader.split(";")) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }
    const key = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!key) {
      continue;
    }
    try {
      result[key] = decodeURIComponent(rawValue);
    } catch {
      result[key] = rawValue;
    }
  }

  return result;
}

function trackUserConnect(userId: string, socketId: string): void {
  let sockets = userSocketIds.get(userId);
  if (!sockets) {
    sockets = new Set();
    userSocketIds.set(userId, sockets);
  }
  sockets.add(socketId);
}

function setActiveConversationForSocket(
  userId: string,
  prevConversationId: string | null,
  nextConversationId: string | null,
): void {
  if (prevConversationId === nextConversationId) {
    return;
  }

  let activeMap = userActiveConversations.get(userId);

  if (prevConversationId && activeMap) {
    const prevCount = activeMap.get(prevConversationId) ?? 0;
    if (prevCount <= 1) {
      activeMap.delete(prevConversationId);
    } else {
      activeMap.set(prevConversationId, prevCount - 1);
    }
    if (activeMap.size === 0) {
      userActiveConversations.delete(userId);
      activeMap = undefined;
    }
  }

  if (nextConversationId) {
    if (!activeMap) {
      activeMap = new Map();
      userActiveConversations.set(userId, activeMap);
    }
    activeMap.set(nextConversationId, (activeMap.get(nextConversationId) ?? 0) + 1);
  }
}

function trackUserDisconnect(
  userId: string,
  socketId: string,
  activeConversationId: string | null,
): void {
  setActiveConversationForSocket(userId, activeConversationId, null);
  const sockets = userSocketIds.get(userId);
  if (!sockets) {
    return;
  }
  sockets.delete(socketId);
  if (sockets.size === 0) {
    userSocketIds.delete(userId);
  }
}

export function isUserOnline(userId: string): boolean {
  const sockets = userSocketIds.get(userId);
  return Boolean(sockets && sockets.size > 0);
}

export function isUserViewingConversation(userId: string, conversationId: string): boolean {
  const active = userActiveConversations.get(userId);
  if (!active) {
    return false;
  }
  return (active.get(conversationId) ?? 0) > 0;
}

export function getUserRoom(userId: string): string {
  return `user:${userId}`;
}

export function getConversationRoom(conversationId: string): string {
  return `conversation:${conversationId}`;
}

export function getAssignmentRoom(requestId: string): string {
  return `assignment:${requestId}`;
}

export function emitToUser(userId: string, event: string, payload: unknown): void {
  ioServer?.to(getUserRoom(userId)).emit(event, payload);
}

export function emitToConversation(conversationId: string, event: string, payload: unknown): void {
  ioServer?.to(getConversationRoom(conversationId)).emit(event, payload);
}

export function emitToAssignment(requestId: string, event: string, payload: unknown): void {
  ioServer?.to(getAssignmentRoom(requestId)).emit(event, payload);
}

export function getSocketServer(): TypedServer | null {
  return ioServer;
}

async function authenticateSocketConnection(
  socket: TypedSocket,
  next: (err?: Error) => void,
): Promise<void> {
  try {
    const cookies = parseCookies(socket.handshake.headers.cookie);
    const rawToken = cookies[env.sessionCookieName];
    const auth = await resolveAuthenticatedSessionFromToken(rawToken);
    if (!auth) {
      next(new Error("UNAUTHORIZED"));
      return;
    }

    socket.data.auth = auth;
    socket.data.joinedConversations = new Set<string>();
    socket.data.activeConversationId = null;
    next();
  } catch (error) {
    logger.warn("Socket handshake authentication failed", {
      message: error instanceof Error ? error.message : "Unknown error",
    });
    next(new Error("UNAUTHORIZED"));
  }
}

function extractConversationId(payload: unknown): string {
  if (typeof payload !== "object" || payload === null) {
    return "";
  }
  const value = (payload as { conversationId?: unknown }).conversationId;
  return typeof value === "string" ? value.trim() : "";
}

function extractRequestId(payload: unknown): string {
  if (typeof payload !== "object" || payload === null) {
    return "";
  }
  const value = (payload as { requestId?: unknown }).requestId;
  return typeof value === "string" ? value.trim() : "";
}

export function initSocketServer(httpServer: HttpServer): TypedServer {
  if (ioServer) {
    return ioServer;
  }

  const io: TypedServer = new Server(httpServer, {
    cors: {
      origin: env.allowedOrigins,
      credentials: true,
    },
    transports: ["websocket", "polling"],
  });

  io.use((socket, next) => {
    void authenticateSocketConnection(socket, next);
  });

  io.on("connection", (socket) => {
    const userId = socket.data.auth.user.id;

    void socket.join(getUserRoom(userId));
    trackUserConnect(userId, socket.id);

    socket.on(
      "conversation:join",
      (payload: unknown, ack?: (response: { ok: boolean; error?: string }) => void) => {
        const conversationId = extractConversationId(payload);
        if (!conversationId) {
          ack?.({ ok: false, error: "INVALID_CONVERSATION_ID" });
          return;
        }

        void (async () => {
          try {
            const prisma = getPrismaClient();
            const membership = await prisma.conversationParticipant.findUnique({
              where: {
                conversationId_userId: {
                  conversationId,
                  userId,
                },
              },
              select: { id: true },
            });

            if (!membership) {
              ack?.({ ok: false, error: "FORBIDDEN" });
              return;
            }

            await socket.join(getConversationRoom(conversationId));
            socket.data.joinedConversations.add(conversationId);
            setActiveConversationForSocket(
              userId,
              socket.data.activeConversationId,
              conversationId,
            );
            socket.data.activeConversationId = conversationId;
            ack?.({ ok: true });
          } catch (error) {
            logger.warn("Failed to join conversation room", {
              userId,
              conversationId,
              message: error instanceof Error ? error.message : "Unknown error",
            });
            ack?.({ ok: false, error: "INTERNAL_ERROR" });
          }
        })();
      },
    );

    socket.on("conversation:leave", (payload: unknown) => {
      const conversationId = extractConversationId(payload);
      if (!conversationId) {
        return;
      }

      void socket.leave(getConversationRoom(conversationId));
      socket.data.joinedConversations.delete(conversationId);
      if (socket.data.activeConversationId === conversationId) {
        setActiveConversationForSocket(userId, socket.data.activeConversationId, null);
        socket.data.activeConversationId = null;
      }
    });

    socket.on("conversation:focus", (payload: unknown) => {
      const rawId = extractConversationId(payload);
      const conversationId = rawId || null;

      if (conversationId && !socket.data.joinedConversations.has(conversationId)) {
        return;
      }

      setActiveConversationForSocket(userId, socket.data.activeConversationId, conversationId);
      socket.data.activeConversationId = conversationId;
    });

    socket.on(
      "assignment:join",
      (payload: unknown, ack?: (response: { ok: boolean; error?: string }) => void) => {
        const requestId = extractRequestId(payload);
        if (!requestId) {
          ack?.({ ok: false, error: "INVALID_REQUEST_ID" });
          return;
        }

        void (async () => {
          try {
            const prisma = getPrismaClient();
            const reqRow = await prisma.assignmentRequest.findFirst({
              where: {
                id: requestId,
                deletedAt: null,
                status: { not: AssignmentRequestStatus.DELETED },
              },
              select: { collegeId: true },
            });

            if (!reqRow || !hasCollegeAccess(socket.data.auth, reqRow.collegeId)) {
              ack?.({ ok: false, error: "FORBIDDEN" });
              return;
            }

            await socket.join(getAssignmentRoom(requestId));
            ack?.({ ok: true });
          } catch (error) {
            logger.warn("Failed to join assignment room", {
              userId,
              requestId,
              message: error instanceof Error ? error.message : "Unknown error",
            });
            ack?.({ ok: false, error: "INTERNAL_ERROR" });
          }
        })();
      },
    );

    socket.on("assignment:leave", (payload: unknown) => {
      const requestId = extractRequestId(payload);
      if (!requestId) {
        return;
      }
      void socket.leave(getAssignmentRoom(requestId));
    });

    socket.on("disconnect", () => {
      trackUserDisconnect(userId, socket.id, socket.data.activeConversationId);
      socket.data.joinedConversations.clear();
      socket.data.activeConversationId = null;
    });
  });

  ioServer = io;
  return io;
}

export async function closeSocketServer(): Promise<void> {
  userSocketIds.clear();
  userActiveConversations.clear();
  if (!ioServer) {
    return;
  }
  const current = ioServer;
  ioServer = null;
  await current.close();
}
