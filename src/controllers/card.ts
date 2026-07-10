import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.ts";
import { db } from "../db/index.ts";
import {
  cards,
  lists,
  boards,
  cardAssignments,
  users,
  comments,
  attachments,
  activities,
  notifications,
} from "../db/schema.ts";
import { eq, and, asc, inArray, desc } from "drizzle-orm";
import { checkBoardPermission } from "./board.ts";
import { broadcastToBoard, broadcastNotification } from "../socket/index.ts";

// Log activity helper
async function logCardActivity(
  boardId: number,
  cardId: number,
  userId: number,
  action: string,
  details: string
) {
  try {
    const [act] = await db
      .insert(activities)
      .values({
        boardId,
        cardId,
        userId,
        action,
        details,
      })
      .returning();

    // Query action with user details to broadcast
    const [actWithUser] = await db
      .select({
        id: activities.id,
        action: activities.action,
        details: activities.details,
        createdAt: activities.createdAt,
        user: {
          id: users.id,
          name: users.name,
          photoUrl: users.photoUrl,
        },
      })
      .from(activities)
      .innerJoin(users, eq(activities.userId, users.id))
      .where(eq(activities.id, act.id))
      .limit(1);

    broadcastToBoard(boardId, "activity_logged", actWithUser);
  } catch (err) {
    console.error("Failed to log activity:", err);
  }
}

// Get full details of a card
export const getCardDetails = async (req: AuthRequest, res: Response) => {
  try {
    const cardId = parseInt(req.params.id);
    if (isNaN(cardId)) {
      return res.status(400).json({ success: false, message: "Invalid card ID" });
    }

    const userId = req.user!.id;

    // Find card and list to verify permission
    const [cardRecord] = await db
      .select()
      .from(cards)
      .where(eq(cards.id, cardId))
      .limit(1);

    if (!cardRecord) {
      return res.status(404).json({ success: false, message: "Card not found" });
    }

    const [listRecord] = await db
      .select()
      .from(lists)
      .where(eq(lists.id, cardRecord.listId))
      .limit(1);

    const permission = await checkBoardPermission(userId, listRecord.boardId);
    if (!permission || !permission.role) {
      return res.status(403).json({ success: false, message: "Forbidden: You do not have access to this board" });
    }

    // Fetch comments with user profiles
    const cardComments = await db
      .select({
        id: comments.id,
        content: comments.content,
        createdAt: comments.createdAt,
        user: {
          id: users.id,
          name: users.name,
          email: users.email,
          photoUrl: users.photoUrl,
        },
      })
      .from(comments)
      .innerJoin(users, eq(comments.userId, users.id))
      .where(eq(comments.cardId, cardId))
      .orderBy(desc(comments.createdAt));

    // Fetch assignments with profiles
    const assignments = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        photoUrl: users.photoUrl,
      })
      .from(cardAssignments)
      .innerJoin(users, eq(cardAssignments.userId, users.id))
      .where(eq(cardAssignments.cardId, cardId));

    // Fetch attachments
    const cardAttachments = await db
      .select()
      .from(attachments)
      .where(eq(attachments.cardId, cardId))
      .orderBy(asc(attachments.createdAt));

    // Fetch activities/history with profiles
    const history = await db
      .select({
        id: activities.id,
        action: activities.action,
        details: activities.details,
        createdAt: activities.createdAt,
        user: {
          id: users.id,
          name: users.name,
          photoUrl: users.photoUrl,
        },
      })
      .from(activities)
      .innerJoin(users, eq(activities.userId, users.id))
      .where(eq(activities.cardId, cardId))
      .orderBy(desc(activities.createdAt));

    res.json({
      success: true,
      message: "Card details retrieved successfully",
      data: {
        ...cardRecord,
        labels: cardRecord.labels ? JSON.parse(cardRecord.labels) : [],
        comments: cardComments,
        assignments,
        attachments: cardAttachments,
        activities: history,
      },
    });
  } catch (error) {
    console.error("Error in getCardDetails:", error);
    res.status(500).json({ success: false, message: "Server error retrieving card details" });
  }
};

// Create a card
export const createCard = async (req: AuthRequest, res: Response) => {
  try {
    const { listId, title, description, priority, labels, dueDate, position } = req.body;

    if (!listId) {
      return res.status(400).json({ success: false, message: "List ID is required" });
    }
    if (!title) {
      return res.status(400).json({ success: false, message: "Card title is required" });
    }

    const userId = req.user!.id;

    // Find list to get boardId
    const [listRecord] = await db
      .select()
      .from(lists)
      .where(eq(lists.id, listId))
      .limit(1);

    if (!listRecord) {
      return res.status(404).json({ success: false, message: "List not found" });
    }

    const permission = await checkBoardPermission(userId, listRecord.boardId);
    if (!permission || !permission.role) {
      return res.status(403).json({ success: false, message: "Forbidden: You do not have access to this board" });
    }

    // Determine position if not provided
    let cardPos = position;
    if (cardPos === undefined) {
      const existingCards = await db
        .select()
        .from(cards)
        .where(eq(cards.listId, listId));
      cardPos = existingCards.length * 1000 + 1000;
    }

    const [newCard] = await db
      .insert(cards)
      .values({
        listId,
        title,
        description: description || null,
        priority: priority || "medium",
        labels: labels ? JSON.stringify(labels) : JSON.stringify([]),
        dueDate: dueDate || null,
        position: cardPos,
      })
      .returning();

    const formattedCard = {
      ...newCard,
      labels: labels || [],
      assignments: [],
      attachmentsCount: 0,
    };

    // Log activity
    await logCardActivity(
      listRecord.boardId,
      newCard.id,
      userId,
      "created_card",
      `created card "${title}"`
    );

    // Broadcast to board
    broadcastToBoard(listRecord.boardId, "card_created", formattedCard);

    res.status(211).json({
      success: true,
      message: "Card created successfully",
      data: formattedCard,
    });
  } catch (error) {
    console.error("Error in createCard:", error);
    res.status(500).json({ success: false, message: "Server error creating card" });
  }
};

// Update card details
export const updateCard = async (req: AuthRequest, res: Response) => {
  try {
    const cardId = parseInt(req.params.id);
    const { title, description, priority, labels, dueDate, listId, position } = req.body;

    if (isNaN(cardId)) {
      return res.status(400).json({ success: false, message: "Invalid card ID" });
    }

    const userId = req.user!.id;

    // Find original card
    const [cardRecord] = await db
      .select()
      .from(cards)
      .where(eq(cards.id, cardId))
      .limit(1);

    if (!cardRecord) {
      return res.status(404).json({ success: false, message: "Card not found" });
    }

    // Find original list
    const [listRecord] = await db
      .select()
      .from(lists)
      .where(eq(lists.id, cardRecord.listId))
      .limit(1);

    const permission = await checkBoardPermission(userId, listRecord.boardId);
    if (!permission || !permission.role) {
      return res.status(403).json({ success: false, message: "Forbidden: You do not have access to this board" });
    }

    // Update details
    const [updatedCard] = await db
      .update(cards)
      .set({
        title: title !== undefined ? title : undefined,
        description: description !== undefined ? description : undefined,
        priority: priority !== undefined ? priority : undefined,
        labels: labels !== undefined ? JSON.stringify(labels) : undefined,
        dueDate: dueDate !== undefined ? dueDate : undefined,
        listId: listId !== undefined ? listId : undefined,
        position: position !== undefined ? position : undefined,
        updatedAt: new Date(),
      })
      .where(eq(cards.id, cardId))
      .returning();

    // Log appropriate activity
    let logMsg = `updated card "${updatedCard.title}"`;
    if (title && title !== cardRecord.title) {
      logMsg = `renamed card from "${cardRecord.title}" to "${title}"`;
    } else if (priority && priority !== cardRecord.priority) {
      logMsg = `changed priority of "${updatedCard.title}" to ${priority}`;
    } else if (listId && listId !== cardRecord.listId) {
      const [destList] = await db
        .select()
        .from(lists)
        .where(eq(lists.id, listId))
        .limit(1);
      logMsg = `moved card "${updatedCard.title}" to "${destList?.name || "another list"}"`;
    }

    await logCardActivity(
      listRecord.boardId,
      cardId,
      userId,
      listId && listId !== cardRecord.listId ? "moved_card" : "updated_card",
      logMsg
    );

    const formattedCard = {
      ...updatedCard,
      labels: updatedCard.labels ? JSON.parse(updatedCard.labels) : [],
    };

    // Broadcast to board
    broadcastToBoard(listRecord.boardId, "card_updated", formattedCard);

    res.json({
      success: true,
      message: "Card updated successfully",
      data: formattedCard,
    });
  } catch (error) {
    console.error("Error in updateCard:", error);
    res.status(500).json({ success: false, message: "Server error updating card" });
  }
};

// Reorder cards positions (batch update)
export const reorderCards = async (req: AuthRequest, res: Response) => {
  try {
    const boardId = parseInt(req.params.boardId);
    const { orders } = req.body; // Array of { id: number, listId: number, position: number }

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
          .update(cards)
          .set({
            listId: item.listId,
            position: item.position,
            updatedAt: new Date(),
          })
          .where(eq(cards.id, item.id));
      }
    });

    // Broadcast reorder to other clients
    broadcastToBoard(boardId, "cards_reordered", orders);

    res.json({
      success: true,
      message: "Cards reordered successfully",
      data: orders,
    });
  } catch (error) {
    console.error("Error in reorderCards:", error);
    res.status(500).json({ success: false, message: "Server error reordering cards" });
  }
};

// Assign/Unassign user to card
export const assignUser = async (req: AuthRequest, res: Response) => {
  try {
    const cardId = parseInt(req.params.id);
    const { targetUserId } = req.body;

    if (isNaN(cardId) || !targetUserId) {
      return res.status(400).json({ success: false, message: "Invalid parameters" });
    }

    const userId = req.user!.id;

    // Find card and board
    const [cardRecord] = await db.select().from(cards).where(eq(cards.id, cardId)).limit(1);
    if (!cardRecord) return res.status(404).json({ success: false, message: "Card not found" });

    const [listRecord] = await db.select().from(lists).where(eq(lists.id, cardRecord.listId)).limit(1);
    const permission = await checkBoardPermission(userId, listRecord.boardId);
    if (!permission || !permission.role) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    // Fetch target user profile
    const [assignedUser] = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
    if (!assignedUser) return res.status(404).json({ success: false, message: "Target user not found" });

    // Check if already assigned
    const existing = await db
      .select()
      .from(cardAssignments)
      .where(and(eq(cardAssignments.cardId, cardId), eq(cardAssignments.userId, targetUserId)))
      .limit(1);

    let assignAction = "assigned";
    if (existing.length > 0) {
      // Unassign
      await db
        .delete(cardAssignments)
        .where(and(eq(cardAssignments.cardId, cardId), eq(cardAssignments.userId, targetUserId)));
      assignAction = "unassigned";
    } else {
      // Assign
      await db.insert(cardAssignments).values({ cardId, userId: targetUserId });

      // Create a notification for the assigned user (if not self)
      if (targetUserId !== userId) {
        const [notif] = await db
          .insert(notifications)
          .values({
            userId: targetUserId,
            senderId: userId,
            type: "assignment",
            details: JSON.stringify({
              cardId,
              cardTitle: cardRecord.title,
              boardId: listRecord.boardId,
              message: `${req.user!.name || "Someone"} assigned you to "${cardRecord.title}"`,
            }),
          })
          .returning();

        broadcastNotification(targetUserId, {
          ...notif,
          sender: { id: userId, name: req.user!.name, photoUrl: req.user!.photoUrl },
        });
      }
    }

    const logMsg = `${assignAction} ${assignedUser.name || assignedUser.email} to card "${cardRecord.title}"`;
    await logCardActivity(listRecord.boardId, cardId, userId, "assign_member", logMsg);

    // Fetch current assignments list to broadcast
    const updatedAssignments = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        photoUrl: users.photoUrl,
      })
      .from(cardAssignments)
      .innerJoin(users, eq(cardAssignments.userId, users.id))
      .where(eq(cardAssignments.cardId, cardId));

    broadcastToBoard(listRecord.boardId, "card_assignments_updated", {
      cardId,
      assignments: updatedAssignments,
    });

    res.json({
      success: true,
      message: `User ${assignAction} successfully`,
      data: updatedAssignments,
    });
  } catch (error) {
    console.error("Error in assignUser:", error);
    res.status(500).json({ success: false, message: "Server error assigning user" });
  }
};

// Delete a card
export const deleteCard = async (req: AuthRequest, res: Response) => {
  try {
    const cardId = parseInt(req.params.id);

    if (isNaN(cardId)) {
      return res.status(400).json({ success: false, message: "Invalid card ID" });
    }

    const userId = req.user!.id;

    // Find card and list to get boardId
    const [cardRecord] = await db
      .select()
      .from(cards)
      .where(eq(cards.id, cardId))
      .limit(1);

    if (!cardRecord) {
      return res.status(404).json({ success: false, message: "Card not found" });
    }

    const [listRecord] = await db
      .select()
      .from(lists)
      .where(eq(lists.id, cardRecord.listId))
      .limit(1);

    const permission = await checkBoardPermission(userId, listRecord.boardId);
    if (!permission || !permission.role) {
      return res.status(403).json({ success: false, message: "Forbidden: You do not have access to this board" });
    }

    await db.delete(cards).where(eq(cards.id, cardId));

    // Log board activity
    await logCardActivity(
      listRecord.boardId,
      0, // card is deleted, set to 0 or null
      userId,
      "deleted_card",
      `deleted card "${cardRecord.title}"`
    );

    // Broadcast to board
    broadcastToBoard(listRecord.boardId, "card_deleted", { id: cardId, listId: cardRecord.listId });

    res.json({
      success: true,
      message: "Card deleted successfully",
      data: { id: cardId, listId: cardRecord.listId },
    });
  } catch (error) {
    console.error("Error in deleteCard:", error);
    res.status(500).json({ success: false, message: "Server error deleting card" });
  }
};

// Add attachment URL/reference
export const addAttachment = async (req: AuthRequest, res: Response) => {
  try {
    const cardId = parseInt(req.params.id);
    const { name, url, type } = req.body;

    if (isNaN(cardId) || !name || !url) {
      return res.status(400).json({ success: false, message: "Invalid attachment parameters" });
    }

    const userId = req.user!.id;
    const [cardRecord] = await db.select().from(cards).where(eq(cards.id, cardId)).limit(1);
    if (!cardRecord) return res.status(404).json({ success: false, message: "Card not found" });

    const [listRecord] = await db.select().from(lists).where(eq(lists.id, cardRecord.listId)).limit(1);
    const permission = await checkBoardPermission(userId, listRecord.boardId);
    if (!permission || !permission.role) return res.status(403).json({ success: false, message: "Forbidden" });

    const [newAttachment] = await db
      .insert(attachments)
      .values({
        cardId,
        name,
        url,
        type: type || null,
      })
      .returning();

    await logCardActivity(
      listRecord.boardId,
      cardId,
      userId,
      "add_attachment",
      `added attachment "${name}"`
    );

    // Broadcast updated attachments count/list
    broadcastToBoard(listRecord.boardId, "attachment_added", {
      cardId,
      attachment: newAttachment,
    });

    res.status(211).json({
      success: true,
      message: "Attachment added successfully",
      data: newAttachment,
    });
  } catch (error) {
    console.error("Error in addAttachment:", error);
    res.status(500).json({ success: false, message: "Server error adding attachment" });
  }
};

// Delete attachment
export const deleteAttachment = async (req: AuthRequest, res: Response) => {
  try {
    const attachmentId = parseInt(req.params.id);

    if (isNaN(attachmentId)) {
      return res.status(400).json({ success: false, message: "Invalid attachment ID" });
    }

    const userId = req.user!.id;

    // Find attachment
    const [attachRecord] = await db
      .select()
      .from(attachments)
      .where(eq(attachments.id, attachmentId))
      .limit(1);

    if (!attachRecord) return res.status(404).json({ success: false, message: "Attachment not found" });

    const [cardRecord] = await db.select().from(cards).where(eq(cards.id, attachRecord.cardId)).limit(1);
    const [listRecord] = await db.select().from(lists).where(eq(lists.id, cardRecord.listId)).limit(1);
    const permission = await checkBoardPermission(userId, listRecord.boardId);
    if (!permission || !permission.role) return res.status(403).json({ success: false, message: "Forbidden" });

    await db.delete(attachments).where(eq(attachments.id, attachmentId));

    await logCardActivity(
      listRecord.boardId,
      cardRecord.id,
      userId,
      "delete_attachment",
      `deleted attachment "${attachRecord.name}"`
    );

    broadcastToBoard(listRecord.boardId, "attachment_deleted", {
      cardId: cardRecord.id,
      attachmentId,
    });

    res.json({
      success: true,
      message: "Attachment deleted successfully",
      data: { id: attachmentId, cardId: cardRecord.id },
    });
  } catch (error) {
    console.error("Error in deleteAttachment:", error);
    res.status(500).json({ success: false, message: "Server error deleting attachment" });
  }
};
