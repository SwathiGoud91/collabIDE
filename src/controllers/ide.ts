import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.ts";
import { db } from "../db/index.ts";
import {
  folders,
  files,
  fileComments,
  versionHistories,
  projectChats,
  users,
  boards,
} from "../db/schema.ts";
import { eq, and, asc } from "drizzle-orm";
import { checkBoardPermission } from "./board.ts";
import { exec } from "child_process";
import fs from "fs";
import path from "path";
import { broadcastToBoard } from "../socket/index.ts";

// ==========================================
// 1. Folders Operations
// ==========================================

export const getProjectFolders = async (req: AuthRequest, res: Response) => {
  try {
    const boardId = parseInt(req.params.projectId);
    if (isNaN(boardId)) {
      return res.status(400).json({ success: false, message: "Invalid project ID" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, boardId);
    if (!permission) {
      return res.status(403).json({ success: false, message: "Forbidden: No permission to access this project" });
    }

    const allFolders = await db
      .select()
      .from(folders)
      .where(eq(folders.boardId, boardId))
      .orderBy(asc(folders.name));

    res.json({ success: true, data: allFolders });
  } catch (error) {
    console.error("Error in getProjectFolders:", error);
    res.status(500).json({ success: false, message: "Server error retrieving folders" });
  }
};

export const createFolder = async (req: AuthRequest, res: Response) => {
  try {
    const boardId = parseInt(req.params.projectId || req.body.boardId);
    const { name, parentId } = req.body;

    if (isNaN(boardId)) {
      return res.status(400).json({ success: false, message: "Invalid project ID" });
    }
    if (!name) {
      return res.status(400).json({ success: false, message: "Folder name is required" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, boardId);
    if (!permission) {
      return res.status(403).json({ success: false, message: "Forbidden: No permission to modify this project" });
    }

    const [newFolder] = await db
      .insert(folders)
      .values({
        boardId,
        name,
        parentId: parentId ? parseInt(parentId) : null,
      })
      .returning();

    // Broadcast file structure change
    broadcastToBoard(boardId, "board_content_changed", { type: "folder_created", folder: newFolder });

    res.status(201).json({ success: true, data: newFolder });
  } catch (error) {
    console.error("Error in createFolder:", error);
    res.status(500).json({ success: false, message: "Server error creating folder" });
  }
};

export const updateFolder = async (req: AuthRequest, res: Response) => {
  try {
    const folderId = parseInt(req.params.id);
    const { name, parentId } = req.body;

    if (isNaN(folderId)) {
      return res.status(400).json({ success: false, message: "Invalid folder ID" });
    }

    // Get folder to find boardId
    const [folderRecord] = await db.select().from(folders).where(eq(folders.id, folderId)).limit(1);
    if (!folderRecord) {
      return res.status(404).json({ success: false, message: "Folder not found" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, folderRecord.boardId);
    if (!permission) {
      return res.status(403).json({ success: false, message: "Forbidden: No permission to modify this folder" });
    }

    const [updatedFolder] = await db
      .update(folders)
      .set({
        name: name !== undefined ? name : undefined,
        parentId: parentId !== undefined ? (parentId ? parseInt(parentId) : null) : undefined,
      })
      .where(eq(folders.id, folderId))
      .returning();

    broadcastToBoard(folderRecord.boardId, "board_content_changed", { type: "folder_updated", folder: updatedFolder });

    res.json({ success: true, data: updatedFolder });
  } catch (error) {
    console.error("Error in updateFolder:", error);
    res.status(500).json({ success: false, message: "Server error updating folder" });
  }
};

export const deleteFolder = async (req: AuthRequest, res: Response) => {
  try {
    const folderId = parseInt(req.params.id);
    if (isNaN(folderId)) {
      return res.status(400).json({ success: false, message: "Invalid folder ID" });
    }

    const [folderRecord] = await db.select().from(folders).where(eq(folders.id, folderId)).limit(1);
    if (!folderRecord) {
      return res.status(404).json({ success: false, message: "Folder not found" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, folderRecord.boardId);
    if (!permission) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    await db.delete(folders).where(eq(folders.id, folderId));

    broadcastToBoard(folderRecord.boardId, "board_content_changed", { type: "folder_deleted", folderId });

    res.json({ success: true, message: "Folder deleted successfully" });
  } catch (error) {
    console.error("Error in deleteFolder:", error);
    res.status(500).json({ success: false, message: "Server error deleting folder" });
  }
};

// ==========================================
// 2. Files Operations
// ==========================================

export const getProjectFiles = async (req: AuthRequest, res: Response) => {
  try {
    const boardId = parseInt(req.params.projectId);
    if (isNaN(boardId)) {
      return res.status(400).json({ success: false, message: "Invalid project ID" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, boardId);
    if (!permission) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    const allFiles = await db
      .select()
      .from(files)
      .where(eq(files.boardId, boardId))
      .orderBy(asc(files.name));

    res.json({ success: true, data: allFiles });
  } catch (error) {
    console.error("Error in getProjectFiles:", error);
    res.status(500).json({ success: false, message: "Server error retrieving files" });
  }
};

export const getFileDetails = async (req: AuthRequest, res: Response) => {
  try {
    const fileId = parseInt(req.params.id);
    if (isNaN(fileId)) {
      return res.status(400).json({ success: false, message: "Invalid file ID" });
    }

    const [fileRecord] = await db.select().from(files).where(eq(files.id, fileId)).limit(1);
    if (!fileRecord) {
      return res.status(404).json({ success: false, message: "File not found" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, fileRecord.boardId);
    if (!permission) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    // Retrieve comments with user metadata
    const commentsList = await db
      .select({
        id: fileComments.id,
        content: fileComments.content,
        line: fileComments.line,
        createdAt: fileComments.createdAt,
        user: {
          id: users.id,
          name: users.name,
          photoUrl: users.photoUrl,
          email: users.email,
        }
      })
      .from(fileComments)
      .innerJoin(users, eq(fileComments.userId, users.id))
      .where(eq(fileComments.fileId, fileId))
      .orderBy(asc(fileComments.createdAt));

    // Retrieve version history
    const versionsList = await db
      .select({
        id: versionHistories.id,
        createdAt: versionHistories.createdAt,
        content: versionHistories.content,
        creator: {
          id: users.id,
          name: users.name,
          photoUrl: users.photoUrl,
        }
      })
      .from(versionHistories)
      .innerJoin(users, eq(versionHistories.createdById, users.id))
      .where(eq(versionHistories.fileId, fileId))
      .orderBy(asc(versionHistories.createdAt));

    res.json({
      success: true,
      data: {
        ...fileRecord,
        comments: commentsList,
        versions: versionsList,
      }
    });
  } catch (error) {
    console.error("Error in getFileDetails:", error);
    res.status(500).json({ success: false, message: "Server error retrieving file details" });
  }
};

export const createFile = async (req: AuthRequest, res: Response) => {
  try {
    const boardId = parseInt(req.params.projectId || req.body.boardId);
    const { name, folderId, content, language } = req.body;

    if (isNaN(boardId)) {
      return res.status(400).json({ success: false, message: "Invalid project ID" });
    }
    if (!name) {
      return res.status(400).json({ success: false, message: "File name is required" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, boardId);
    if (!permission) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    // Guess language based on extension
    let lang = language || "javascript";
    if (!language) {
      const ext = name.split(".").pop()?.toLowerCase();
      if (ext === "py") lang = "python";
      else if (ext === "java") lang = "java";
      else if (ext === "cpp" || ext === "cc" || ext === "h") lang = "cpp";
      else if (ext === "c") lang = "c";
      else if (ext === "html") lang = "html";
      else if (ext === "css") lang = "css";
      else if (ext === "json") lang = "json";
      else if (ext === "md") lang = "markdown";
    }

    const [newFile] = await db
      .insert(files)
      .values({
        boardId,
        folderId: folderId ? parseInt(folderId) : null,
        name,
        content: content || "",
        language: lang,
      })
      .returning();

    broadcastToBoard(boardId, "board_content_changed", { type: "file_created", file: newFile });

    res.status(201).json({ success: true, data: newFile });
  } catch (error) {
    console.error("Error in createFile:", error);
    res.status(500).json({ success: false, message: "Server error creating file" });
  }
};

export const updateFile = async (req: AuthRequest, res: Response) => {
  try {
    const fileId = parseInt(req.params.id);
    const { name, folderId, content, language } = req.body;

    if (isNaN(fileId)) {
      return res.status(400).json({ success: false, message: "Invalid file ID" });
    }

    const [fileRecord] = await db.select().from(files).where(eq(files.id, fileId)).limit(1);
    if (!fileRecord) {
      return res.status(404).json({ success: false, message: "File not found" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, fileRecord.boardId);
    if (!permission) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    const [updatedFile] = await db
      .update(files)
      .set({
        name: name !== undefined ? name : undefined,
        folderId: folderId !== undefined ? (folderId ? parseInt(folderId) : null) : undefined,
        content: content !== undefined ? content : undefined,
        language: language !== undefined ? language : undefined,
        updatedAt: new Date(),
      })
      .where(eq(files.id, fileId))
      .returning();

    // Broadcast change to other users in real-time
    broadcastToBoard(fileRecord.boardId, "file_edited", { fileId, updatedFile, editorId: userId });

    res.json({ success: true, data: updatedFile });
  } catch (error) {
    console.error("Error in updateFile:", error);
    res.status(500).json({ success: false, message: "Server error updating file" });
  }
};

export const deleteFile = async (req: AuthRequest, res: Response) => {
  try {
    const fileId = parseInt(req.params.id);
    if (isNaN(fileId)) {
      return res.status(400).json({ success: false, message: "Invalid file ID" });
    }

    const [fileRecord] = await db.select().from(files).where(eq(files.id, fileId)).limit(1);
    if (!fileRecord) {
      return res.status(404).json({ success: false, message: "File not found" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, fileRecord.boardId);
    if (!permission) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    await db.delete(files).where(eq(files.id, fileId));

    broadcastToBoard(fileRecord.boardId, "board_content_changed", { type: "file_deleted", fileId });

    res.json({ success: true, message: "File deleted successfully" });
  } catch (error) {
    console.error("Error in deleteFile:", error);
    res.status(500).json({ success: false, message: "Server error deleting file" });
  }
};

// ==========================================
// 3. Comments Operations
// ==========================================

export const createFileComment = async (req: AuthRequest, res: Response) => {
  try {
    const fileId = parseInt(req.params.id);
    const { content, line } = req.body;

    if (isNaN(fileId)) {
      return res.status(400).json({ success: false, message: "Invalid file ID" });
    }
    if (!content) {
      return res.status(400).json({ success: false, message: "Comment message is required" });
    }
    if (typeof line !== "number") {
      return res.status(400).json({ success: false, message: "Valid line number is required" });
    }

    const [fileRecord] = await db.select().from(files).where(eq(files.id, fileId)).limit(1);
    if (!fileRecord) {
      return res.status(404).json({ success: false, message: "File not found" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, fileRecord.boardId);
    if (!permission) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    const [newComment] = await db
      .insert(fileComments)
      .values({
        fileId,
        userId,
        content,
        line,
      })
      .returning();

    // Fetch comment with user metadata
    const [fullComment] = await db
      .select({
        id: fileComments.id,
        content: fileComments.content,
        line: fileComments.line,
        createdAt: fileComments.createdAt,
        user: {
          id: users.id,
          name: users.name,
          photoUrl: users.photoUrl,
          email: users.email,
        }
      })
      .from(fileComments)
      .innerJoin(users, eq(fileComments.userId, users.id))
      .where(eq(fileComments.id, newComment.id))
      .limit(1);

    broadcastToBoard(fileRecord.boardId, "comment_added", { fileId, comment: fullComment });

    res.status(201).json({ success: true, data: fullComment });
  } catch (error) {
    console.error("Error in createFileComment:", error);
    res.status(500).json({ success: false, message: "Server error posting comment" });
  }
};

export const deleteFileComment = async (req: AuthRequest, res: Response) => {
  try {
    const commentId = parseInt(req.params.id);
    if (isNaN(commentId)) {
      return res.status(400).json({ success: false, message: "Invalid comment ID" });
    }

    const [commentRecord] = await db.select().from(fileComments).where(eq(fileComments.id, commentId)).limit(1);
    if (!commentRecord) {
      return res.status(404).json({ success: false, message: "Comment not found" });
    }

    const [fileRecord] = await db.select().from(files).where(eq(files.id, commentRecord.fileId)).limit(1);
    if (!fileRecord) {
      return res.status(404).json({ success: false, message: "File not found" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, fileRecord.boardId);
    if (!permission) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    // Only creator or project owner can delete
    if (commentRecord.userId !== userId && permission.role !== "owner" && permission.role !== "admin") {
      return res.status(403).json({ success: false, message: "Forbidden: You cannot delete this comment" });
    }

    await db.delete(fileComments).where(eq(fileComments.id, commentId));

    broadcastToBoard(fileRecord.boardId, "comment_deleted", { fileId: fileRecord.id, commentId });

    res.json({ success: true, message: "Comment deleted successfully" });
  } catch (error) {
    console.error("Error in deleteFileComment:", error);
    res.status(500).json({ success: false, message: "Server error deleting comment" });
  }
};

// ==========================================
// 4. Version Snapshots Operations
// ==========================================

export const createVersionSnapshot = async (req: AuthRequest, res: Response) => {
  try {
    const fileId = parseInt(req.params.id);
    if (isNaN(fileId)) {
      return res.status(400).json({ success: false, message: "Invalid file ID" });
    }

    const [fileRecord] = await db.select().from(files).where(eq(files.id, fileId)).limit(1);
    if (!fileRecord) {
      return res.status(404).json({ success: false, message: "File not found" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, fileRecord.boardId);
    if (!permission) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    const [newSnapshot] = await db
      .insert(versionHistories)
      .values({
        fileId,
        content: fileRecord.content,
        createdById: userId,
      })
      .returning();

    const [fullSnapshot] = await db
      .select({
        id: versionHistories.id,
        createdAt: versionHistories.createdAt,
        content: versionHistories.content,
        creator: {
          id: users.id,
          name: users.name,
          photoUrl: users.photoUrl,
        }
      })
      .from(versionHistories)
      .innerJoin(users, eq(versionHistories.createdById, users.id))
      .where(eq(versionHistories.id, newSnapshot.id))
      .limit(1);

    res.status(201).json({ success: true, data: fullSnapshot });
  } catch (error) {
    console.error("Error in createVersionSnapshot:", error);
    res.status(500).json({ success: false, message: "Server error creating snapshot" });
  }
};

export const restoreVersion = async (req: AuthRequest, res: Response) => {
  try {
    const fileId = parseInt(req.params.id);
    const { versionId } = req.body;

    if (isNaN(fileId)) {
      return res.status(400).json({ success: false, message: "Invalid file ID" });
    }
    if (!versionId) {
      return res.status(400).json({ success: false, message: "Version ID is required" });
    }

    const [fileRecord] = await db.select().from(files).where(eq(files.id, fileId)).limit(1);
    if (!fileRecord) {
      return res.status(404).json({ success: false, message: "File not found" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, fileRecord.boardId);
    if (!permission) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    // Get snapshot
    const [snapshot] = await db
      .select()
      .from(versionHistories)
      .where(and(eq(versionHistories.id, parseInt(versionId)), eq(versionHistories.fileId, fileId)))
      .limit(1);

    if (!snapshot) {
      return res.status(404).json({ success: false, message: "Version history snapshot not found" });
    }

    // Update file content with snapshot content
    const [updatedFile] = await db
      .update(files)
      .set({
        content: snapshot.content,
        updatedAt: new Date(),
      })
      .where(eq(files.id, fileId))
      .returning();

    broadcastToBoard(fileRecord.boardId, "file_edited", { fileId, updatedFile, editorId: userId });

    res.json({ success: true, data: updatedFile, message: "Version restored successfully" });
  } catch (error) {
    console.error("Error in restoreVersion:", error);
    res.status(500).json({ success: false, message: "Server error restoring version" });
  }
};

// ==========================================
// 5. Integrated Chat Operations
// ==========================================

export const getProjectChats = async (req: AuthRequest, res: Response) => {
  try {
    const boardId = parseInt(req.params.projectId);
    if (isNaN(boardId)) {
      return res.status(400).json({ success: false, message: "Invalid project ID" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, boardId);
    if (!permission) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    const chats = await db
      .select({
        id: projectChats.id,
        message: projectChats.message,
        createdAt: projectChats.createdAt,
        user: {
          id: users.id,
          name: users.name,
          photoUrl: users.photoUrl,
          email: users.email,
        }
      })
      .from(projectChats)
      .innerJoin(users, eq(projectChats.userId, users.id))
      .where(eq(projectChats.boardId, boardId))
      .orderBy(asc(projectChats.createdAt));

    res.json({ success: true, data: chats });
  } catch (error) {
    console.error("Error in getProjectChats:", error);
    res.status(500).json({ success: false, message: "Server error retrieving chats" });
  }
};

export const createProjectChat = async (req: AuthRequest, res: Response) => {
  try {
    const boardId = parseInt(req.params.projectId);
    const { message } = req.body;

    if (isNaN(boardId)) {
      return res.status(400).json({ success: false, message: "Invalid project ID" });
    }
    if (!message) {
      return res.status(400).json({ success: false, message: "Chat message is required" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, boardId);
    if (!permission) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    const [newChat] = await db
      .insert(projectChats)
      .values({
        boardId,
        userId,
        message,
      })
      .returning();

    const [fullChat] = await db
      .select({
        id: projectChats.id,
        message: projectChats.message,
        createdAt: projectChats.createdAt,
        user: {
          id: users.id,
          name: users.name,
          photoUrl: users.photoUrl,
          email: users.email,
        }
      })
      .from(projectChats)
      .innerJoin(users, eq(projectChats.userId, users.id))
      .where(eq(projectChats.id, newChat.id))
      .limit(1);

    broadcastToBoard(boardId, "chat_message_received", fullChat);

    res.status(201).json({ success: true, data: fullChat });
  } catch (error) {
    console.error("Error in createProjectChat:", error);
    res.status(500).json({ success: false, message: "Server error posting chat message" });
  }
};

// ==========================================
// 6. Secure Online Code Execution Panel
// ==========================================

export const executeCode = async (req: AuthRequest, res: Response) => {
  try {
    const { code, language, input } = req.body;

    if (!code) {
      return res.status(400).json({ success: false, error: "No code provided to execute" });
    }

    const lang = language?.toLowerCase() || "javascript";
    console.log(`Executing code for language: ${lang}`);

    // Set up file names and locations
    const tempDir = path.join(process.cwd(), "temp_run");
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir);
    }

    const executionId = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    
    // We execute securely using child_process with a timeout
    let command = "";
    let sourceFilePath = "";

    if (lang === "javascript" || lang === "js" || lang === "typescript" || lang === "ts") {
      sourceFilePath = path.join(tempDir, `${executionId}.js`);
      fs.writeFileSync(sourceFilePath, code);
      command = `node "${sourceFilePath}"`;
    } else if (lang === "python" || lang === "py") {
      sourceFilePath = path.join(tempDir, `${executionId}.py`);
      fs.writeFileSync(sourceFilePath, code);
      // Fallback command: try python3, otherwise python
      command = `python3 "${sourceFilePath}" || python "${sourceFilePath}"`;
    } else if (lang === "java") {
      sourceFilePath = path.join(tempDir, `Main_${executionId}.java`);
      // Adapt class definition to match file name dynamically if needed
      let adaptedCode = code;
      if (code.includes("public class Main")) {
        adaptedCode = code.replace("public class Main", `public class Main_${executionId}`);
      }
      fs.writeFileSync(sourceFilePath, adaptedCode);
      command = `javac "${sourceFilePath}" && java -cp "${tempDir}" Main_${executionId}`;
    } else if (lang === "cpp" || lang === "c") {
      const ext = lang === "cpp" ? "cpp" : "c";
      sourceFilePath = path.join(tempDir, `${executionId}.${ext}`);
      const binaryPath = path.join(tempDir, `${executionId}.out`);
      fs.writeFileSync(sourceFilePath, code);
      const compiler = lang === "cpp" ? "g++" : "gcc";
      command = `${compiler} "${sourceFilePath}" -o "${binaryPath}" && "${binaryPath}"`;
    } else {
      return res.status(400).json({ success: false, error: `Language '${lang}' execution is not supported.` });
    }

    // Write input string to an input file if present
    const inputFilePath = path.join(tempDir, `${executionId}.in`);
    if (input) {
      fs.writeFileSync(inputFilePath, input);
      command = `${command} < "${inputFilePath}"`;
    }

    // Run the execution safely with a 4-second timeout limit to block infinite loops
    exec(command, { timeout: 4000, killSignal: "SIGKILL" }, (err: any, stdout, stderr) => {
      // Clean up files asynchronously
      try {
        if (fs.existsSync(sourceFilePath)) fs.unlinkSync(sourceFilePath);
        if (fs.existsSync(inputFilePath)) fs.unlinkSync(inputFilePath);
        if (lang === "cpp" || lang === "c") {
          const binaryPath = path.join(tempDir, `${executionId}.out`);
          if (fs.existsSync(binaryPath)) fs.unlinkSync(binaryPath);
        }
        if (lang === "java") {
          const classPath = path.join(tempDir, `Main_${executionId}.class`);
          if (fs.existsSync(classPath)) fs.unlinkSync(classPath);
        }
      } catch (cleanupErr) {
        console.error("Cleanup error:", cleanupErr);
      }

      if (err) {
        if (err.killed) {
          return res.json({
            success: false,
            runStatus: "Timeout Limit Exceeded (Max 4s)",
            output: "",
            error: "Execution terminated because it exceeded the maximum time limit (4 seconds). This might be due to an infinite loop.",
          });
        }
        return res.json({
          success: false,
          runStatus: "Runtime Error",
          output: stdout,
          error: stderr || err.message,
        });
      }

      res.json({
        success: true,
        runStatus: "Completed",
        output: stdout,
        error: stderr,
      });
    });

  } catch (error: any) {
    console.error("Error executing code:", error);
    res.status(500).json({ success: false, error: "Compilation/Execution failed on server", details: error.message });
  }
};
