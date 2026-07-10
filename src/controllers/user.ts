import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.ts";
import { db } from "../db/index.ts";
import { users, notifications } from "../db/schema.ts";
import { eq, and, desc, like, or } from "drizzle-orm";

// Get user profile
export const getProfile = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const [profile] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!profile) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    res.json({
      success: true,
      message: "Profile retrieved successfully",
      data: profile,
    });
  } catch (error) {
    console.error("Error in getProfile:", error);
    res.status(500).json({ success: false, message: "Server error retrieving profile" });
  }
};

// Update profile details
export const updateProfile = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { name, photoUrl } = req.body;

    const [updated] = await db
      .update(users)
      .set({
        name: name !== undefined ? name : undefined,
        photoUrl: photoUrl !== undefined ? photoUrl : undefined,
      })
      .where(eq(users.id, userId))
      .returning();

    res.json({
      success: true,
      message: "Profile updated successfully",
      data: updated,
    });
  } catch (error) {
    console.error("Error in updateProfile:", error);
    res.status(500).json({ success: false, message: "Server error updating profile" });
  }
};

// Search users by name or email
export const searchUsers = async (req: AuthRequest, res: Response) => {
  try {
    const query = req.query.q as string;
    if (!query) {
      return res.json({ success: true, data: [] });
    }

    const matched = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        photoUrl: users.photoUrl,
      })
      .from(users)
      .where(
        or(
          like(users.email, `%${query}%`),
          like(users.name, `%${query}%`)
        )
      )
      .limit(10);

    res.json({
      success: true,
      message: "Users matched",
      data: matched,
    });
  } catch (error) {
    console.error("Error in searchUsers:", error);
    res.status(500).json({ success: false, message: "Server error searching users" });
  }
};

// Retrieve notifications for current user
export const getNotifications = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;

    const userNotifs = await db
      .select({
        id: notifications.id,
        type: notifications.type,
        details: notifications.details,
        isRead: notifications.isRead,
        createdAt: notifications.createdAt,
        sender: {
          id: users.id,
          name: users.name,
          photoUrl: users.photoUrl,
        },
      })
      .from(notifications)
      .leftJoin(users, eq(notifications.senderId, users.id))
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(30);

    const formatted = userNotifs.map((n) => ({
      ...n,
      details: n.details ? JSON.parse(n.details) : {},
    }));

    res.json({
      success: true,
      message: "Notifications retrieved successfully",
      data: formatted,
    });
  } catch (error) {
    console.error("Error in getNotifications:", error);
    res.status(500).json({ success: false, message: "Server error retrieving notifications" });
  }
};

// Mark notifications as read
export const markNotificationRead = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const notifId = parseInt(req.params.id);

    if (isNaN(notifId)) {
      // Mark all as read
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(eq(notifications.userId, userId));

      return res.json({
        success: true,
        message: "All notifications marked as read",
        data: null,
      });
    }

    const [updated] = await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, notifId), eq(notifications.userId, userId)))
      .returning();

    res.json({
      success: true,
      message: "Notification marked as read",
      data: updated,
    });
  } catch (error) {
    console.error("Error in markNotificationRead:", error);
    res.status(500).json({ success: false, message: "Server error updating notification" });
  }
};
