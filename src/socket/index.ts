import { Server as SocketIOServer, Socket } from "socket.io";
import { Server as HTTPServer } from "http";
import { adminAuth } from "../lib/firebase-admin.ts";

let io: SocketIOServer | null = null;

// Track active board rooms and socket mappings
export function initSocketServer(server: HTTPServer) {
  io = new SocketIOServer(server, {
    cors: {
      origin: "*", // In production, we can restrict this, but * is safe for preview
      methods: ["GET", "POST"],
    },
  });

  // Authentication Middleware for Sockets
  io.use(async (socket: Socket, next) => {
    const tokenStr = socket.handshake.auth?.token || socket.handshake.headers?.authorization;
    if (!tokenStr) {
      return next(new Error("Authentication error: No token provided"));
    }

    const token = tokenStr.startsWith("Bearer ") ? tokenStr.split(" ")[1] : tokenStr;

    try {
      const decoded = await adminAuth.verifyIdToken(token);
      socket.data = {
        uid: decoded.uid,
        email: decoded.email,
        name: decoded.name || decoded.email?.split("@")[0],
      };
      next();
    } catch (error) {
      console.error("Socket authentication failed:", error);
      next(new Error("Authentication error: Invalid token"));
    }
  });

  io.on("connection", (socket: Socket) => {
    console.log(`Socket connected: ${socket.id} (${socket.data.email})`);

    // Join a board room
    socket.on("join_board", (boardId: string | number) => {
      const room = `board:${boardId}`;
      socket.join(room);
      console.log(`Socket ${socket.id} joined room: ${room}`);
    });

    // Leave a board room
    socket.on("leave_board", (boardId: string | number) => {
      const room = `board:${boardId}`;
      socket.leave(room);
      console.log(`Socket ${socket.id} left room: ${room}`);
    });

    // Handle user typing state if desired
    socket.on("typing", (data: { boardId: string | number; userName: string; cardId?: number }) => {
      socket.to(`board:${data.boardId}`).emit("user_typing", {
        userName: data.userName,
        cardId: data.cardId,
      });
    });

    // Real-Time Collaborative IDE Cursor Sharing
    socket.on("cursor_move", (data: { boardId: string | number; fileId: number; cursor: any; user: any }) => {
      socket.to(`board:${data.boardId}`).emit("cursor_updated", {
        socketId: socket.id,
        fileId: data.fileId,
        cursor: data.cursor,
        user: data.user,
      });
    });

    // Real-Time File Collaboration Sync
    socket.on("code_sync", (data: { boardId: string | number; fileId: number; content: string; editorId: number }) => {
      socket.to(`board:${data.boardId}`).emit("code_synced", {
        fileId: data.fileId,
        content: data.content,
        editorId: data.editorId,
      });
    });

    socket.on("disconnect", () => {
      console.log(`Socket disconnected: ${socket.id}`);
    });
  });

  return io;
}

// Global broadcast helpers
export function broadcastToBoard(boardId: string | number, event: string, data: any) {
  if (io) {
    io.to(`board:${boardId}`).emit(event, data);
  }
}

export function broadcastNotification(userId: number, notification: any) {
  if (io) {
    // We can emit to a user-specific room if they are connected
    io.emit(`notification:${userId}`, notification);
  }
}
