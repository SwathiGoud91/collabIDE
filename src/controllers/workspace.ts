import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.ts";
import { db } from "../db/index.ts";
import { workspaces, workspaceMembers, users } from "../db/schema.ts";
import { eq, and, inArray } from "drizzle-orm";

// Helper to check member permissions
export async function checkWorkspacePermission(userId: number, workspaceId: number) {
  const result = await db
    .select()
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId)
      )
    )
    .limit(1);

  if (result.length === 0) return null;
  return result[0].role; // 'owner' | 'admin' | 'member'
}

// Get all workspaces for the current user
export const getWorkspaces = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;

    // Find all workspace IDs where user is a member
    const memberships = await db
      .select()
      .from(workspaceMembers)
      .where(eq(workspaceMembers.userId, userId));

    if (memberships.length === 0) {
      return res.json({
        success: true,
        message: "No workspaces found",
        data: [],
      });
    }

    const workspaceIds = memberships.map((m) => m.workspaceId);

    const userWorkspaces = await db
      .select()
      .from(workspaces)
      .where(inArray(workspaces.id, workspaceIds));

    // For each workspace, fetch members count and roles
    const data = [];
    for (const ws of userWorkspaces) {
      const role = memberships.find((m) => m.workspaceId === ws.id)?.role;
      
      const members = await db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          photoUrl: users.photoUrl,
          role: workspaceMembers.role,
        })
        .from(workspaceMembers)
        .innerJoin(users, eq(workspaceMembers.userId, users.id))
        .where(eq(workspaceMembers.workspaceId, ws.id));

      data.push({
        ...ws,
        role,
        members,
      });
    }

    res.json({
      success: true,
      message: "Workspaces retrieved successfully",
      data,
    });
  } catch (error) {
    console.error("Error in getWorkspaces:", error);
    res.status(500).json({ success: false, message: "Server error retrieving workspaces" });
  }
};

// Create a new workspace
export const createWorkspace = async (req: AuthRequest, res: Response) => {
  try {
    const { name, description } = req.body;
    if (!name) {
      return res.status(400).json({ success: false, message: "Workspace name is required" });
    }

    const userId = req.user!.id;

    // Use a transaction to ensure workspace and owner membership are created together
    const newWorkspace = await db.transaction(async (tx) => {
      const [ws] = await tx
        .insert(workspaces)
        .values({
          name,
          description: description || null,
        })
        .returning();

      await tx.insert(workspaceMembers).values({
        workspaceId: ws.id,
        userId,
        role: "owner",
      });

      return ws;
    });

    res.status(211).json({
      success: true,
      message: "Workspace created successfully",
      data: {
        ...newWorkspace,
        role: "owner",
        members: [
          {
            id: req.user!.id,
            name: req.user!.name,
            email: req.user!.email,
            photoUrl: req.user!.photoUrl,
            role: "owner",
          },
        ],
      },
    });
  } catch (error) {
    console.error("Error in createWorkspace:", error);
    res.status(500).json({ success: false, message: "Server error creating workspace" });
  }
};

// Update workspace
export const updateWorkspace = async (req: AuthRequest, res: Response) => {
  try {
    const workspaceId = parseInt(req.params.id);
    const { name, description } = req.body;

    if (isNaN(workspaceId)) {
      return res.status(400).json({ success: false, message: "Invalid workspace ID" });
    }

    const userId = req.user!.id;
    const role = await checkWorkspacePermission(userId, workspaceId);

    if (!role || (role !== "owner" && role !== "admin")) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: You do not have permission to update this workspace",
      });
    }

    const [updated] = await db
      .update(workspaces)
      .set({
        name: name !== undefined ? name : undefined,
        description: description !== undefined ? description : undefined,
        updatedAt: new Date(),
      })
      .where(eq(workspaces.id, workspaceId))
      .returning();

    res.json({
      success: true,
      message: "Workspace updated successfully",
      data: updated,
    });
  } catch (error) {
    console.error("Error in updateWorkspace:", error);
    res.status(500).json({ success: false, message: "Server error updating workspace" });
  }
};

// Delete workspace
export const deleteWorkspace = async (req: AuthRequest, res: Response) => {
  try {
    const workspaceId = parseInt(req.params.id);

    if (isNaN(workspaceId)) {
      return res.status(400).json({ success: false, message: "Invalid workspace ID" });
    }

    const userId = req.user!.id;
    const role = await checkWorkspacePermission(userId, workspaceId);

    if (role !== "owner") {
      return res.status(403).json({
        success: false,
        message: "Forbidden: Only the workspace owner can delete it",
      });
    }

    await db.delete(workspaces).where(eq(workspaces.id, workspaceId));

    res.json({
      success: true,
      message: "Workspace deleted successfully",
      data: { id: workspaceId },
    });
  } catch (error) {
    console.error("Error in deleteWorkspace:", error);
    res.status(500).json({ success: false, message: "Server error deleting workspace" });
  }
};

// Invite user to workspace by email
export const inviteMember = async (req: AuthRequest, res: Response) => {
  try {
    const workspaceId = parseInt(req.params.id);
    const { email, role } = req.body; // role defaults to 'member'

    if (isNaN(workspaceId)) {
      return res.status(400).json({ success: false, message: "Invalid workspace ID" });
    }

    if (!email) {
      return res.status(400).json({ success: false, message: "User email is required" });
    }

    const userId = req.user!.id;
    const currentRole = await checkWorkspacePermission(userId, workspaceId);

    if (!currentRole || (currentRole !== "owner" && currentRole !== "admin")) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: You do not have permission to invite members",
      });
    }

    // Find user by email
    const [targetUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (!targetUser) {
      return res.status(404).json({
        success: false,
        message: `User with email "${email}" has not registered on CollabBoard yet. Ask them to sign in first.`,
      });
    }

    // Check if already a member
    const existingMember = await db
      .select()
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.userId, targetUser.id)
        )
      )
      .limit(1);

    if (existingMember.length > 0) {
      return res.status(400).json({
        success: false,
        message: "User is already a member of this workspace",
      });
    }

    await db.insert(workspaceMembers).values({
      workspaceId,
      userId: targetUser.id,
      role: role || "member",
    });

    res.json({
      success: true,
      message: "Member added successfully",
      data: {
        id: targetUser.id,
        name: targetUser.name,
        email: targetUser.email,
        photoUrl: targetUser.photoUrl,
        role: role || "member",
      },
    });
  } catch (error) {
    console.error("Error in inviteMember:", error);
    res.status(500).json({ success: false, message: "Server error inviting member" });
  }
};

// Leave workspace
export const leaveWorkspace = async (req: AuthRequest, res: Response) => {
  try {
    const workspaceId = parseInt(req.params.id);

    if (isNaN(workspaceId)) {
      return res.status(400).json({ success: false, message: "Invalid workspace ID" });
    }

    const userId = req.user!.id;
    const role = await checkWorkspacePermission(userId, workspaceId);

    if (!role) {
      return res.status(400).json({ success: false, message: "You are not a member of this workspace" });
    }

    if (role === "owner") {
      return res.status(400).json({
        success: false,
        message: "Workspace owners cannot leave the workspace. Delete it or transfer ownership first.",
      });
    }

    await db
      .delete(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.userId, userId)
        )
      );

    res.json({
      success: true,
      message: "You have left the workspace successfully",
      data: { id: workspaceId },
    });
  } catch (error) {
    console.error("Error in leaveWorkspace:", error);
    res.status(500).json({ success: false, message: "Server error leaving workspace" });
  }
};
