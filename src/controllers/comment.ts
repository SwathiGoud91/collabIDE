import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.ts";
import { db } from "../db/index.ts";
import { comments, cards, lists, users, notifications } from "../db/schema.ts";
import { eq, and } from "drizzle-orm";
import { checkBoardPermission } from "./board.ts";
import { broadcastToBoard, broadcastNotification } from "../socket/index.ts";

// Create comment on a card
export const createComment = async (req: AuthRequest, res: Response) => {
  try {
    const cardId = parseInt(req.params.cardId);
    const { content } = req.body;

    if (isNaN(cardId)) {
      return res.status(400).json({ success: false, message: "Invalid card ID" });
    }
    if (!content) {
      return res.status(400).json({ success: false, message: "Comment content is required" });
    }

    const userId = req.user!.id;

    // Find card and board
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

    const [newComment] = await db
      .insert(comments)
      .values({
        cardId,
        userId,
        content,
      })
      .returning();

    // Formatted comment with user profile for real-time update
    const formattedComment = {
      ...newComment,
      user: {
        id: req.user!.id,
        name: req.user!.name,
        email: req.user!.email,
        photoUrl: req.user!.photoUrl,
      },
    };

    // Notify card owner/members if appropriate (optional or simple notification)
    // We can also broadcast this to everyone viewing this board
    broadcastToBoard(listRecord.boardId, "comment_added", {
      cardId,
      comment: formattedComment,
    });

    res.status(211).json({
      success: true,
      message: "Comment added successfully",
      data: formattedComment,
    });
  } catch (error) {
    console.error("Error in createComment:", error);
    res.status(500).json({ success: false, message: "Server error creating comment" });
  }
};

// Edit a comment
export const updateComment = async (req: AuthRequest, res: Response) => {
  try {
    const commentId = parseInt(req.params.id);
    const { content } = req.body;

    if (isNaN(commentId) || !content) {
      return res.status(400).json({ success: false, message: "Invalid comment parameters" });
    }

    const userId = req.user!.id;

    // Find comment
    const [commentRecord] = await db
      .select()
      .from(comments)
      .where(eq(comments.id, commentId))
      .limit(1);

    if (!commentRecord) {
      return res.status(404).json({ success: false, message: "Comment not found" });
    }

    if (commentRecord.userId !== userId) {
      return res.status(403).json({ success: false, message: "Forbidden: You can only edit your own comments" });
    }

    // Get board id to broadcast update
    const [cardRecord] = await db.select().from(cards).where(eq(cards.id, commentRecord.cardId)).limit(1);
    const [listRecord] = await db.select().from(lists).where(eq(lists.id, cardRecord.listId)).limit(1);

    const [updatedComment] = await db
      .update(comments)
      .set({
        content,
        updatedAt: new Date(),
      })
      .where(eq(comments.id, commentId))
      .returning();

    const formattedComment = {
      ...updatedComment,
      user: {
        id: req.user!.id,
        name: req.user!.name,
        email: req.user!.email,
        photoUrl: req.user!.photoUrl,
      },
    };

    broadcastToBoard(listRecord.boardId, "comment_updated", {
      cardId: cardRecord.id,
      comment: formattedComment,
    });

    res.json({
      success: true,
      message: "Comment updated successfully",
      data: formattedComment,
    });
  } catch (error) {
    console.error("Error in updateComment:", error);
    res.status(500).json({ success: false, message: "Server error updating comment" });
  }
};

// Delete a comment
export const deleteComment = async (req: AuthRequest, res: Response) => {
  try {
    const commentId = parseInt(req.params.id);

    if (isNaN(commentId)) {
      return res.status(400).json({ success: false, message: "Invalid comment ID" });
    }

    const userId = req.user!.id;

    // Find comment
    const [commentRecord] = await db
      .select()
      .from(comments)
      .where(eq(comments.id, commentId))
      .limit(1);

    if (!commentRecord) {
      return res.status(404).json({ success: false, message: "Comment not found" });
    }

    // A user can delete their comment, OR a board owner/admin can delete comments! (Highly professional!)
    const [cardRecord] = await db.select().from(cards).where(eq(cards.id, commentRecord.cardId)).limit(1);
    const [listRecord] = await db.select().from(lists).where(eq(lists.id, cardRecord.listId)).limit(1);
    const permission = await checkBoardPermission(userId, listRecord.boardId);

    if (commentRecord.userId !== userId && permission?.role !== "owner" && permission?.role !== "admin") {
      return res.status(403).json({ success: false, message: "Forbidden: You do not have permission to delete this comment" });
    }

    await db.delete(comments).where(eq(comments.id, commentId));

    broadcastToBoard(listRecord.boardId, "comment_deleted", {
      cardId: cardRecord.id,
      commentId,
    });

    res.json({
      success: true,
      message: "Comment deleted successfully",
      data: { id: commentId, cardId: cardRecord.id },
    });
  } catch (error) {
    console.error("Error in deleteComment:", error);
    res.status(500).json({ success: false, message: "Server error deleting comment" });
  }
};
