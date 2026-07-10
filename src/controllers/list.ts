import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.ts";
import { db } from "../db/index.ts";
import { lists, cards, users, cardAssignments, attachments } from "../db/schema.ts";
import { eq, and, asc, inArray } from "drizzle-orm";
import { checkBoardPermission } from "./board.ts";
import { broadcastToBoard } from "../socket/index.ts";

// Get all lists in a board, with cards, comments count, and assignments
export const getLists = async (req: AuthRequest, res: Response) => {
  try {
    const boardId = parseInt(req.params.boardId);
    if (isNaN(boardId)) {
      return res.status(400).json({ success: false, message: "Invalid board ID" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, boardId);

    if (!permission || !permission.role) {
      return res.status(403).json({ success: false, message: "Forbidden: You do not have access to this board" });
    }

    // Get all lists ordered by position
    const boardLists = await db
      .select()
      .from(lists)
      .where(eq(lists.boardId, boardId))
      .orderBy(asc(lists.position));

    const data = [];
    for (const list of boardLists) {
      // Get cards in this list ordered by position
      const listCards = await db
        .select()
        .from(cards)
        .where(eq(cards.listId, list.id))
        .orderBy(asc(cards.position));

      const cardsWithDetails = [];
      for (const card of listCards) {
        // Fetch assigned users
        const assigned = await db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
            photoUrl: users.photoUrl,
          })
          .from(cardAssignments)
          .innerJoin(users, eq(cardAssignments.userId, users.id))
          .where(eq(cardAssignments.cardId, card.id));

        // Fetch attachments count
        const cardAttachments = await db
          .select()
          .from(attachments)
          .where(eq(attachments.cardId, card.id));

        cardsWithDetails.push({
          ...card,
          labels: card.labels ? JSON.parse(card.labels) : [],
          assignments: assigned,
          attachmentsCount: cardAttachments.length,
        });
      }

      data.push({
        ...list,
        cards: cardsWithDetails,
      });
    }

    res.json({
      success: true,
      message: "Lists retrieved successfully",
      data,
    });
  } catch (error) {
    console.error("Error in getLists:", error);
    res.status(500).json({ success: false, message: "Server error retrieving lists" });
  }
};

// Create a list
export const createList = async (req: AuthRequest, res: Response) => {
  try {
    const boardId = parseInt(req.params.boardId);
    const { name, position } = req.body;

    if (isNaN(boardId)) {
      return res.status(400).json({ success: false, message: "Invalid board ID" });
    }

    if (!name) {
      return res.status(400).json({ success: false, message: "List name is required" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, boardId);

    if (!permission || !permission.role) {
      return res.status(403).json({ success: false, message: "Forbidden: You do not have access to this board" });
    }

    // Determine position if not provided
    let listPos = position;
    if (listPos === undefined) {
      const existingLists = await db
        .select()
        .from(lists)
        .where(eq(lists.boardId, boardId));
      listPos = existingLists.length * 1000 + 1000;
    }

    const [newList] = await db
      .insert(lists)
      .values({
        boardId,
        name,
        position: listPos,
      })
      .returning();

    const result = {
      ...newList,
      cards: [],
    };

    // Broadcast to board
    broadcastToBoard(boardId, "list_created", result);

    res.status(211).json({
      success: true,
      message: "List created successfully",
      data: result,
    });
  } catch (error) {
    console.error("Error in createList:", error);
    res.status(500).json({ success: false, message: "Server error creating list" });
  }
};

// Update/Rename a list
export const updateList = async (req: AuthRequest, res: Response) => {
  try {
    const listId = parseInt(req.params.id);
    const { name, position } = req.body;

    if (isNaN(listId)) {
      return res.status(400).json({ success: false, message: "Invalid list ID" });
    }

    // Find list
    const [listRecord] = await db
      .select()
      .from(lists)
      .where(eq(lists.id, listId))
      .limit(1);

    if (!listRecord) {
      return res.status(404).json({ success: false, message: "List not found" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, listRecord.boardId);

    if (!permission || !permission.role) {
      return res.status(403).json({ success: false, message: "Forbidden: You do not have access to this board" });
    }

    const [updatedList] = await db
      .update(lists)
      .set({
        name: name !== undefined ? name : undefined,
        position: position !== undefined ? position : undefined,
      })
      .where(eq(lists.id, listId))
      .returning();

    // Broadcast update
    broadcastToBoard(listRecord.boardId, "list_updated", updatedList);

    res.json({
      success: true,
      message: "List updated successfully",
      data: updatedList,
    });
  } catch (error) {
    console.error("Error in updateList:", error);
    res.status(500).json({ success: false, message: "Server error updating list" });
  }
};

// Reorder lists (positions batch update)
export const reorderLists = async (req: AuthRequest, res: Response) => {
  try {
    const boardId = parseInt(req.params.boardId);
    const { orders } = req.body; // Array of { id: number, position: number }

    if (isNaN(boardId)) {
      return res.status(400).json({ success: false, message: "Invalid board ID" });
    }

    if (!Array.isArray(orders)) {
      return res.status(400).json({ success: false, message: "Orders array is required" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, boardId);

    if (!permission || !permission.role) {
      return res.status(403).json({ success: false, message: "Forbidden: You do not have access to this board" });
    }

    // Update positions in a transaction
    await db.transaction(async (tx) => {
      for (const item of orders) {
        await tx
          .update(lists)
          .set({ position: item.position })
          .where(and(eq(lists.id, item.id), eq(lists.boardId, boardId)));
      }
    });

    // Broadcast reorder
    broadcastToBoard(boardId, "lists_reordered", orders);

    res.json({
      success: true,
      message: "Lists reordered successfully",
      data: orders,
    });
  } catch (error) {
    console.error("Error in reorderLists:", error);
    res.status(500).json({ success: false, message: "Server error reordering lists" });
  }
};

// Delete a list
export const deleteList = async (req: AuthRequest, res: Response) => {
  try {
    const listId = parseInt(req.params.id);

    if (isNaN(listId)) {
      return res.status(400).json({ success: false, message: "Invalid list ID" });
    }

    // Find list
    const [listRecord] = await db
      .select()
      .from(lists)
      .where(eq(lists.id, listId))
      .limit(1);

    if (!listRecord) {
      return res.status(404).json({ success: false, message: "List not found" });
    }

    const userId = req.user!.id;
    const permission = await checkBoardPermission(userId, listRecord.boardId);

    if (!permission || !permission.role) {
      return res.status(403).json({ success: false, message: "Forbidden: You do not have access to this board" });
    }

    await db.delete(lists).where(eq(lists.id, listId));

    // Broadcast delete
    broadcastToBoard(listRecord.boardId, "list_deleted", { id: listId });

    res.json({
      success: true,
      message: "List deleted successfully",
      data: { id: listId },
    });
  } catch (error) {
    console.error("Error in deleteList:", error);
    res.status(500).json({ success: false, message: "Server error deleting list" });
  }
};
