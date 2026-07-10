import "dotenv/config";
import express, { Response, NextFunction } from "express";
import { createServer as createHttpServer } from "http";
import path from "path";
import { createServer as createViteServer } from "vite";
import { initSocketServer } from "./src/socket/index.ts";
import { requireAuth, AuthRequest } from "./src/middlewares/auth.ts";

// Import Controllers
import {
  getWorkspaces,
  createWorkspace,
  updateWorkspace,
  deleteWorkspace,
  inviteMember,
  leaveWorkspace,
} from "./src/controllers/workspace.ts";

import {
  getBoards,
  createBoard,
  updateBoard,
  deleteBoard,
} from "./src/controllers/board.ts";

import {
  getLists,
  createList,
  updateList,
  reorderLists,
  deleteList,
} from "./src/controllers/list.ts";

import {
  getCardDetails,
  createCard,
  updateCard,
  reorderCards,
  assignUser,
  deleteCard,
  addAttachment,
  deleteAttachment,
} from "./src/controllers/card.ts";

import {
  createComment,
  updateComment,
  deleteComment,
} from "./src/controllers/comment.ts";

import {
  getProfile,
  updateProfile,
  searchUsers,
  getNotifications,
  markNotificationRead,
} from "./src/controllers/user.ts";

import {
  getProjectFolders,
  createFolder,
  updateFolder,
  deleteFolder,
  getProjectFiles,
  getFileDetails,
  createFile,
  updateFile,
  deleteFile,
  createFileComment,
  deleteFileComment,
  createVersionSnapshot,
  restoreVersion,
  getProjectChats,
  createProjectChat,
  executeCode,
} from "./src/controllers/ide.ts";

import {
  chatWithAI,
  explainError,
  refactorCode,
} from "./src/controllers/ai.ts";

async function startServer() {
  // Automatically run database migrations/schema push on startup if database is configured
  const connectionString = process.env.DATABASE_URL || process.env.SQL_DATABASE_URL;
  if (connectionString) {
    console.log("Database connection detected. Running database schema push automatically...");
    const { execSync } = await import("child_process");
    let success = false;

    // Redundant Fallback Method 1: Using local npm script
    try {
      console.log("Attempting schema push via 'npm run db:push'...");
      execSync("npm run db:push", { stdio: "inherit" });
      console.log("Database schema pushed successfully via npm script!");
      success = true;
    } catch (err: any) {
      console.warn("Schema push via 'npm run db:push' failed:", err.message || err);
    }

    // Redundant Fallback Method 2: Direct local node execution of drizzle-kit binary
    if (!success) {
      try {
        console.log("Attempting direct schema push via local drizzle-kit binary...");
        execSync("node node_modules/drizzle-kit/bin.cjs push --config=src/db/drizzle.config.ts", { stdio: "inherit" });
        console.log("Database schema pushed successfully via local binary!");
        success = true;
      } catch (err: any) {
        console.warn("Schema push via local drizzle-kit binary failed:", err.message || err);
      }
    }

    // Redundant Fallback Method 3: Standard npx execution
    if (!success) {
      try {
        console.log("Attempting schema push via 'npx drizzle-kit push'...");
        execSync("npx drizzle-kit push --config=src/db/drizzle.config.ts", { stdio: "inherit" });
        console.log("Database schema pushed successfully via npx!");
        success = true;
      } catch (err: any) {
        console.error("Schema push via npx failed:", err.message || err);
      }
    }

    if (!success) {
      console.error("CRITICAL: All database schema push attempts failed. Tables may be missing.");
    }
  } else {
    console.log("No external database URL detected. Running with in-memory SQLite/fallback mode.");
  }

  // Automatically check and install JDK, gcc, g++ on server container startup (runs asynchronously)
  (async () => {
    const { exec } = await import("child_process");
    exec("which javac gcc g++", (err) => {
      if (err) {
        console.log("Compilers missing. Automatically installing JDK and C/C++ compilers in the background...");
        exec("DEBIAN_FRONTEND=noninteractive apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --force-confold --no-install-recommends openjdk-17-jdk-headless gcc g++", (installErr) => {
          if (installErr) {
            console.error("Failed to automatically install compilers:", installErr.message);
          } else {
            console.log("JDK, gcc, and g++ installed successfully inside the server container!");
          }
        });
      } else {
        console.log("Compilers (JDK, gcc, g++) are already available in the container.");
      }
    });
  })();

  const app = express();
  const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3000;

  // Use JSON middleware
  app.use(express.json());

  // Create standard HTTP server and initialize Socket.io
  const httpServer = createHttpServer(app);
  initSocketServer(httpServer);

  // 1. Health check & test endpoints
  app.get("/api/health", (req, res) => {
    res.json({ success: true, message: "CollabBoard API server is running smoothly" });
  });

  // --- API Routes (Protected by default with requireAuth) ---

  // Workspaces
  app.get("/api/workspaces", requireAuth, getWorkspaces);
  app.post("/api/workspaces", requireAuth, createWorkspace);
  app.put("/api/workspaces/:id", requireAuth, updateWorkspace);
  app.delete("/api/workspaces/:id", requireAuth, deleteWorkspace);
  app.post("/api/workspaces/:id/invite", requireAuth, inviteMember);
  app.post("/api/workspaces/:id/leave", requireAuth, leaveWorkspace);

  // Boards
  app.get("/api/workspaces/:workspaceId/boards", requireAuth, getBoards);
  app.post("/api/workspaces/:workspaceId/boards", requireAuth, createBoard);
  app.put("/api/boards/:id", requireAuth, updateBoard);
  app.delete("/api/boards/:id", requireAuth, deleteBoard);

  // Lists
  app.get("/api/boards/:boardId/lists", requireAuth, getLists);
  app.post("/api/boards/:boardId/lists", requireAuth, createList);
  app.put("/api/lists/:id", requireAuth, updateList);
  app.post("/api/boards/:boardId/lists/reorder", requireAuth, reorderLists);
  app.delete("/api/lists/:id", requireAuth, deleteList);

  // Cards
  app.get("/api/cards/:id", requireAuth, getCardDetails);
  app.post("/api/cards", requireAuth, createCard);
  app.put("/api/cards/:id", requireAuth, updateCard);
  app.post("/api/boards/:boardId/cards/reorder", requireAuth, reorderCards);
  app.post("/api/cards/:id/assign", requireAuth, assignUser);
  app.delete("/api/cards/:id", requireAuth, deleteCard);
  app.post("/api/cards/:id/attachments", requireAuth, addAttachment);
  app.delete("/api/attachments/:id", requireAuth, deleteAttachment);

  // Comments
  app.post("/api/cards/:cardId/comments", requireAuth, createComment);
  app.put("/api/comments/:id", requireAuth, updateComment);
  app.delete("/api/comments/:id", requireAuth, deleteComment);

  // User & Profile & Notifications
  app.get("/api/users/profile", requireAuth, getProfile);
  app.put("/api/users/profile", requireAuth, updateProfile);
  app.get("/api/users/search", requireAuth, searchUsers);
  app.get("/api/users/notifications", requireAuth, getNotifications);
  app.put("/api/users/notifications", requireAuth, markNotificationRead);
  app.put("/api/users/notifications/:id", requireAuth, markNotificationRead);

  // CollabIDE Real-Time Collaborative Online Code Editor Routes
  app.get("/api/projects/:projectId/folders", requireAuth, getProjectFolders);
  app.post("/api/projects/:projectId/folders", requireAuth, createFolder);
  app.put("/api/folders/:id", requireAuth, updateFolder);
  app.delete("/api/folders/:id", requireAuth, deleteFolder);

  app.get("/api/projects/:projectId/files", requireAuth, getProjectFiles);
  app.post("/api/projects/:projectId/files", requireAuth, createFile);
  app.get("/api/files/:id", requireAuth, getFileDetails);
  app.put("/api/files/:id", requireAuth, updateFile);
  app.delete("/api/files/:id", requireAuth, deleteFile);

  app.post("/api/files/:id/comments", requireAuth, createFileComment);
  app.delete("/api/file-comments/:id", requireAuth, deleteFileComment);

  app.post("/api/files/:id/versions", requireAuth, createVersionSnapshot);
  app.post("/api/files/:id/versions/restore", requireAuth, restoreVersion);

  app.get("/api/projects/:projectId/chats", requireAuth, getProjectChats);
  app.post("/api/projects/:projectId/chats", requireAuth, createProjectChat);

  app.post("/api/projects/execute", requireAuth, executeCode);

  // Gemini AI endpoints
  app.post("/api/ai/chat", requireAuth, chatWithAI);
  app.post("/api/ai/explain-error", requireAuth, explainError);
  app.post("/api/ai/refactor", requireAuth, refactorCode);

  // Centralized error handling middleware
  app.use((err: any, req: AuthRequest, res: Response, next: NextFunction) => {
    console.error("Unhandled express route error:", err);
    res.status(err.status || 500).json({
      success: false,
      message: err.message || "An unexpected server error occurred",
      error: process.env.NODE_ENV === "production" ? undefined : err.stack,
    });
  });

  // Vite static assets & SPA serving integration
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // Bind server to port 3000 and interface 0.0.0.0
  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`CollabBoard full-stack server running on http://localhost:${PORT}`);
  });
}

startServer();
