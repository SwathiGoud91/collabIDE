export interface User {
  id: number;
  uid: string;
  email: string;
  name: string | null;
  photoUrl: string | null;
  createdAt?: string;
}

export interface WorkspaceMember {
  id: number;
  name: string | null;
  email: string;
  photoUrl: string | null;
  role: "owner" | "admin" | "member";
}

export interface Workspace {
  id: number;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  role: "owner" | "admin" | "member";
  members: WorkspaceMember[];
}

export interface Board {
  id: number;
  workspaceId: number;
  name: string;
  description: string | null;
  color: string;
  createdAt: string;
  updatedAt: string;
}

export interface Card {
  id: number;
  listId: number;
  title: string;
  description: string | null;
  priority: "low" | "medium" | "high";
  labels: string[]; // parsed from JSON array
  dueDate: string | null;
  position: number;
  createdAt: string;
  updatedAt: string;
  assignments: User[];
  attachmentsCount: number;
}

export interface List {
  id: number;
  boardId: number;
  name: string;
  position: number;
  createdAt: string;
  cards: Card[];
}

export interface Comment {
  id: number;
  cardId: number;
  userId: number;
  content: string;
  createdAt: string;
  updatedAt: string;
  user: {
    id: number;
    name: string | null;
    email: string;
    photoUrl: string | null;
  };
}

export interface Attachment {
  id: number;
  cardId: number;
  name: string;
  url: string;
  type: string | null;
  createdAt: string;
}

export interface Activity {
  id: number;
  boardId: number;
  cardId: number | null;
  userId: number;
  action: string;
  details: string;
  createdAt: string;
  user: {
    id: number;
    name: string | null;
    photoUrl: string | null;
  };
}

export interface Notification {
  id: number;
  userId: number;
  senderId: number | null;
  type: "assignment" | "comment" | "invite" | "mention";
  details: {
    cardId?: number;
    cardTitle?: string;
    boardId?: number;
    message?: string;
  };
  isRead: boolean;
  createdAt: string;
  sender?: {
    id: number;
    name: string | null;
    photoUrl: string | null;
  };
}

export interface Folder {
  id: number;
  boardId: number;
  parentId: number | null;
  name: string;
  createdAt: string;
}

export interface File {
  id: number;
  boardId: number;
  folderId: number | null;
  name: string;
  content: string;
  language: string;
  createdAt: string;
  updatedAt: string;
  comments?: FileComment[];
  versions?: VersionHistory[];
}

export interface FileComment {
  id: number;
  fileId: number;
  userId: number;
  content: string;
  line: number;
  createdAt: string;
  user: {
    id: number;
    name: string | null;
    photoUrl: string | null;
    email: string;
  };
}

export interface VersionHistory {
  id: number;
  fileId: number;
  content: string;
  createdAt: string;
  creator: {
    id: number;
    name: string | null;
    photoUrl: string | null;
  };
}

export interface ProjectChat {
  id: number;
  boardId: number;
  userId: number;
  message: string;
  createdAt: string;
  user: {
    id: number;
    name: string | null;
    photoUrl: string | null;
    email: string;
  };
}

