import { integer, pgTable, serial, text, timestamp, boolean } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// 1. Users Table
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  uid: text("uid").notNull().unique(), // Firebase Auth UID
  email: text("email").notNull().unique(),
  name: text("name"),
  photoUrl: text("photo_url"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Users Relations
export const usersRelations = relations(users, ({ many }) => ({
  workspaceMemberships: many(workspaceMembers),
  cardAssignments: many(cardAssignments),
  comments: many(comments),
  activities: many(activities),
  notifications: many(notifications),
  sentNotifications: many(notifications, { relationName: "notificationSender" }),
}));

// 2. Workspaces Table
export const workspaces = pgTable("workspaces", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Workspaces Relations
export const workspacesRelations = relations(workspaces, ({ many }) => ({
  members: many(workspaceMembers),
  boards: many(boards),
}));

// 3. Workspace Members Table
export const workspaceMembers = pgTable("workspace_members", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id")
    .references(() => workspaces.id, { onDelete: "cascade" })
    .notNull(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  role: text("role").notNull(), // 'owner' | 'admin' | 'member'
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Workspace Members Relations
export const workspaceMembersRelations = relations(workspaceMembers, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [workspaceMembers.workspaceId],
    references: [workspaces.id],
  }),
  user: one(users, {
    fields: [workspaceMembers.userId],
    references: [users.id],
  }),
}));

// 4. Boards Table
export const boards = pgTable("boards", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id")
    .references(() => workspaces.id, { onDelete: "cascade" })
    .notNull(),
  name: text("name").notNull(),
  description: text("description"),
  color: text("color").default("blue"), // theme/color name or hex
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Boards Relations
export const boardsRelations = relations(boards, ({ one, many }) => ({
  workspace: one(workspaces, {
    fields: [boards.workspaceId],
    references: [workspaces.id],
  }),
  lists: many(lists),
  activities: many(activities),
}));

// 5. Lists Table
export const lists = pgTable("lists", {
  id: serial("id").primaryKey(),
  boardId: integer("board_id")
    .references(() => boards.id, { onDelete: "cascade" })
    .notNull(),
  name: text("name").notNull(),
  position: integer("position").notNull(), // for ordering lists
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Lists Relations
export const listsRelations = relations(lists, ({ one, many }) => ({
  board: one(boards, {
    fields: [lists.boardId],
    references: [boards.id],
  }),
  cards: many(cards),
}));

// 6. Cards Table
export const cards = pgTable("cards", {
  id: serial("id").primaryKey(),
  listId: integer("list_id")
    .references(() => lists.id, { onDelete: "cascade" })
    .notNull(),
  title: text("title").notNull(),
  description: text("description"),
  priority: text("priority").default("medium").notNull(), // 'low' | 'medium' | 'high'
  labels: text("labels"), // stringified JSON array e.g., ["Feature", "Bug"]
  dueDate: text("due_date"), // YYYY-MM-DD string
  position: integer("position").notNull(), // ordering of cards inside list
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Cards Relations
export const cardsRelations = relations(cards, ({ one, many }) => ({
  list: one(lists, {
    fields: [cards.listId],
    references: [lists.id],
  }),
  assignments: many(cardAssignments),
  comments: many(comments),
  attachments: many(attachments),
  activities: many(activities),
}));

// 7. Card Assignments Table (Many-to-Many for users assigned to cards)
export const cardAssignments = pgTable("card_assignments", {
  id: serial("id").primaryKey(),
  cardId: integer("card_id")
    .references(() => cards.id, { onDelete: "cascade" })
    .notNull(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  assignedAt: timestamp("assigned_at").defaultNow().notNull(),
});

// Card Assignments Relations
export const cardAssignmentsRelations = relations(cardAssignments, ({ one }) => ({
  card: one(cards, {
    fields: [cardAssignments.cardId],
    references: [cards.id],
  }),
  user: one(users, {
    fields: [cardAssignments.userId],
    references: [users.id],
  }),
}));

// 8. Comments Table
export const comments = pgTable("comments", {
  id: serial("id").primaryKey(),
  cardId: integer("card_id")
    .references(() => cards.id, { onDelete: "cascade" })
    .notNull(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Comments Relations
export const commentsRelations = relations(comments, ({ one }) => ({
  card: one(cards, {
    fields: [comments.cardId],
    references: [cards.id],
  }),
  user: one(users, {
    fields: [comments.userId],
    references: [users.id],
  }),
}));

// 9. Activities Table (Audit Log)
export const activities = pgTable("activities", {
  id: serial("id").primaryKey(),
  boardId: integer("board_id")
    .references(() => boards.id, { onDelete: "cascade" })
    .notNull(),
  cardId: integer("card_id")
    .references(() => cards.id, { onDelete: "cascade" }), // Can be null for board-level actions
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  action: text("action").notNull(), // 'created_card' | 'moved_card' | 'commented' | 'assigned_member' | etc.
  details: text("details").notNull(), // descriptive text
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Activities Relations
export const activitiesRelations = relations(activities, ({ one }) => ({
  board: one(boards, {
    fields: [activities.boardId],
    references: [boards.id],
  }),
  card: one(cards, {
    fields: [activities.cardId],
    references: [cards.id],
  }),
  user: one(users, {
    fields: [activities.userId],
    references: [users.id],
  }),
}));

// 10. Notifications Table
export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(), // recipient
  senderId: integer("sender_id")
    .references(() => users.id, { onDelete: "cascade" }), // actor (nullable)
  type: text("type").notNull(), // 'assignment' | 'comment' | 'invite' | 'mention'
  details: text("details").notNull(), // JSON or text payload
  isRead: boolean("is_read").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Notifications Relations
export const notificationsRelations = relations(notifications, ({ one }) => ({
  recipient: one(users, {
    fields: [notifications.userId],
    references: [users.id],
  }),
  sender: one(users, {
    fields: [notifications.senderId],
    references: [users.id],
    relationName: "notificationSender",
  }),
}));

// 11. Attachments Table
export const attachments = pgTable("attachments", {
  id: serial("id").primaryKey(),
  cardId: integer("card_id")
    .references(() => cards.id, { onDelete: "cascade" })
    .notNull(),
  name: text("name").notNull(),
  url: text("url").notNull(),
  type: text("type"), // 'image/png', 'application/pdf', etc.
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Attachments Relations
export const attachmentsRelations = relations(attachments, ({ one }) => ({
  card: one(cards, {
    fields: [attachments.cardId],
    references: [cards.id],
  }),
}));

// 12. Folders Table
export const folders = pgTable("folders", {
  id: serial("id").primaryKey(),
  boardId: integer("board_id")
    .references(() => boards.id, { onDelete: "cascade" })
    .notNull(),
  parentId: integer("parent_id"), // Null for root folders
  name: text("name").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Folders Relations
export const foldersRelations = relations(folders, ({ one, many }) => ({
  board: one(boards, {
    fields: [folders.boardId],
    references: [boards.id],
  }),
  parent: one(folders, {
    fields: [folders.parentId],
    references: [folders.id],
    relationName: "folderHierarchy",
  }),
  subfolders: many(folders, { relationName: "folderHierarchy" }),
  files: many(files),
}));

// 13. Files Table
export const files = pgTable("files", {
  id: serial("id").primaryKey(),
  boardId: integer("board_id")
    .references(() => boards.id, { onDelete: "cascade" })
    .notNull(),
  folderId: integer("folder_id"), // Null for files in the root
  name: text("name").notNull(),
  content: text("content").default("").notNull(),
  language: text("language").default("javascript").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Files Relations
export const filesRelations = relations(files, ({ one, many }) => ({
  board: one(boards, {
    fields: [files.boardId],
    references: [boards.id],
  }),
  folder: one(folders, {
    fields: [files.folderId],
    references: [folders.id],
  }),
  comments: many(fileComments),
  versions: many(versionHistories),
}));

// 14. File Comments Table
export const fileComments = pgTable("file_comments", {
  id: serial("id").primaryKey(),
  fileId: integer("file_id")
    .references(() => files.id, { onDelete: "cascade" })
    .notNull(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  content: text("content").notNull(),
  line: integer("line").notNull(), // Specific code line number (1-indexed)
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// File Comments Relations
export const fileCommentsRelations = relations(fileComments, ({ one }) => ({
  file: one(files, {
    fields: [fileComments.fileId],
    references: [files.id],
  }),
  user: one(users, {
    fields: [fileComments.userId],
    references: [users.id],
  }),
}));

// 15. Version History Table
export const versionHistories = pgTable("version_histories", {
  id: serial("id").primaryKey(),
  fileId: integer("file_id")
    .references(() => files.id, { onDelete: "cascade" })
    .notNull(),
  content: text("content").notNull(),
  createdById: integer("created_by_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Version History Relations
export const versionHistoriesRelations = relations(versionHistories, ({ one }) => ({
  file: one(files, {
    fields: [versionHistories.fileId],
    references: [files.id],
  }),
  creator: one(users, {
    fields: [versionHistories.createdById],
    references: [users.id],
  }),
}));

// 16. Project Chats Table
export const projectChats = pgTable("project_chats", {
  id: serial("id").primaryKey(),
  boardId: integer("board_id")
    .references(() => boards.id, { onDelete: "cascade" })
    .notNull(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  message: text("message").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Project Chats Relations
export const projectChatsRelations = relations(projectChats, ({ one }) => ({
  board: one(boards, {
    fields: [projectChats.boardId],
    references: [boards.id],
  }),
  user: one(users, {
    fields: [projectChats.userId],
    references: [users.id],
  }),
}));

