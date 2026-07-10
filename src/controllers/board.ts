import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.ts";
import { db } from "../db/index.ts";
import { boards, workspaceMembers } from "../db/schema.ts";
import { eq, and } from "drizzle-orm";
import { checkWorkspacePermission } from "./workspace.ts";

// Helper to check board member permissions
export async function checkBoardPermission(userId: number, boardId: number) {
  const [boardRecord] = await db
    .select()
    .from(boards)
    .where(eq(boards.id, boardId))
    .limit(1);

  if (!boardRecord) return null;

  const role = await checkWorkspacePermission(userId, boardRecord.workspaceId);
  return { role, board: boardRecord };
}

// Get all boards in a workspace
export const getBoards = async (req: AuthRequest, res: Response) => {
  try {
    const workspaceId = parseInt(req.params.workspaceId);
    if (isNaN(workspaceId)) {
      return res.status(400).json({ success: false, message: "Invalid workspace ID" });
    }

    const userId = req.user!.id;
    const role = await checkWorkspacePermission(userId, workspaceId);

    if (!role) {
      return res.status(403).json({ success: false, message: "Forbidden: You are not a member of this workspace" });
    }

    const workspaceBoards = await db
      .select()
      .from(boards)
      .where(eq(boards.workspaceId, workspaceId));

    res.json({
      success: true,
      message: "Boards retrieved successfully",
      data: workspaceBoards,
    });
  } catch (error) {
    console.error("Error in getBoards:", error);
    res.status(500).json({ success: false, message: "Server error retrieving boards" });
  }
};

// Create a new board
export const createBoard = async (req: AuthRequest, res: Response) => {
  try {
    const workspaceId = parseInt(req.params.workspaceId);
    const { name, description, color } = req.body;

    if (isNaN(workspaceId)) {
      return res.status(400).json({ success: false, message: "Invalid workspace ID" });
    }

    if (!name) {
      return res.status(400).json({ success: false, message: "Board name is required" });
    }

    const userId = req.user!.id;
    const role = await checkWorkspacePermission(userId, workspaceId);

    if (!role) {
      return res.status(403).json({ success: false, message: "Forbidden: You are not a member of this workspace" });
    }

    const [newBoard] = await db
      .insert(boards)
      .values({
        workspaceId,
        name,
        description: description || null,
        color: color || "blue",
      })
      .returning();

    res.status(211).json({
      success: true,
      message: "Board created successfully",
      data: newBoard,
    });
  } catch (error) {
    console.error("Error in createBoard:", error);
    res.status(500).json({ success: false, message: "Server error creating board" });
  }
};

// Update a board
export const updateBoard = async (req: AuthRequest, res: Response) => {
  try {
    const boardId = parseInt(req.params.id);
    const { name, description, color } = req.body;

    if (isNaN(boardId)) {
      return res.status(400).json({ success: false, message: "Invalid board ID" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, boardId);

    if (!permission) {
      return res.status(404).json({ success: false, message: "Board not found" });
    }

    if (!permission.role || (permission.role !== "owner" && permission.role !== "admin")) {
      return res.status(403).json({ success: false, message: "Forbidden: You do not have permission to update this board" });
    }

    const [updated] = await db
      .update(boards)
      .set({
        name: name !== undefined ? name : undefined,
        description: description !== undefined ? description : undefined,
        color: color !== undefined ? color : undefined,
        updatedAt: new Date(),
      })
      .where(eq(boards.id, boardId))
      .returning();

    res.json({
      success: true,
      message: "Board updated successfully",
      data: updated,
    });
  } catch (error) {
    console.error("Error in updateBoard:", error);
    res.status(500).json({ success: false, message: "Server error updating board" });
  }
};

// Delete a board
export const deleteBoard = async (req: AuthRequest, res: Response) => {
  try {
    const boardId = parseInt(req.params.id);

    if (isNaN(boardId)) {
      return res.status(400).json({ success: false, message: "Invalid board ID" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, boardId);

    if (!permission) {
      return res.status(404).json({ success: false, message: "Board not found" });
    }

    if (permission.role !== "owner" && permission.role !== "admin") {
      return res.status(403).json({ success: false, message: "Forbidden: Only workspace owners and admins can delete boards" });
    }

    await db.delete(boards).where(eq(boards.id, boardId));

    res.json({
      success: true,
      message: "Board deleted successfully",
      data: { id: boardId },
    });
  } catch (error) {
    console.error("Error in deleteBoard:", error);
    res.status(500).json({ success: false, message: "Server error deleting board" });
  }
};
