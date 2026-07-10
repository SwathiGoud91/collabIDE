import React, { useState, useEffect, useRef } from "react";
import Editor, { Monaco } from "@monaco-editor/react";
import { useSocket } from "../contexts/SocketContext.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { api } from "../services/api.ts";
import { Folder, File, FileComment, VersionHistory, ProjectChat } from "../types.ts";
import {
  Folder as FolderIcon,
  FolderOpen,
  FileCode,
  Terminal,
  MessageSquare,
  History,
  Plus,
  Trash2,
  Edit2,
  Play,
  Users,
  ChevronRight,
  ChevronDown,
  Clock,
  Send,
  Save,
  Check,
  X,
  FileText,
  AlertCircle,
  Sparkles,
  Wand2,
  Cpu,
  Bot
} from "lucide-react";

interface IDEWorkspaceProps {
  boardId: number;
  onRefreshProject?: () => void;
}

export default function IDEWorkspace({ boardId, onRefreshProject }: IDEWorkspaceProps) {
  const { socket } = useSocket();
  const { dbUser } = useAuth();

  // File explorer states
  const [foldersList, setFoldersList] = useState<Folder[]>([]);
  const [filesList, setFilesList] = useState<File[]>([]);
  const [expandedFolders, setExpandedFolders] = useState<Record<number, boolean>>({});
  
  // Creation state
  const [showCreateInput, setShowCreateInput] = useState<{ type: "file" | "folder"; parentId: number | null } | null>(null);
  const [newItemName, setNewItemName] = useState("");

  // Editor states
  const [openTabs, setOpenTabs] = useState<File[]>([]);
  const [activeFile, setActiveFile] = useState<File | null>(null);
  const [editorValue, setEditorValue] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  // Panel states
  const [activeRightTab, setActiveRightTab] = useState<"chat" | "comments" | "versions" | "users" | "ai">("ai");
  const [activeBottomTab, setActiveBottomTab] = useState<"terminal" | "input">("terminal");

  // Gemini AI states
  const [aiMode, setAiMode] = useState<"chat" | "refactor">("chat");
  const [aiChatMessages, setAiChatMessages] = useState<Array<{ role: "user" | "model"; text: string }>>([
    { role: "model", text: "Hello! I am your Gemini Copilot. I have context of your active file. Ask me to explain code, find bugs, or suggest optimizations!" }
  ]);
  const [aiPrompt, setAiPrompt] = useState("");
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiRefactorInstruction, setAiRefactorInstruction] = useState("");
  const [aiRefactoredCode, setAiRefactoredCode] = useState("");
  const [aiRefactorExplanation, setAiRefactorExplanation] = useState("");

  // Explain error state
  const [isExplainingError, setIsExplainingError] = useState(false);
  const [aiErrorExplanation, setAiErrorExplanation] = useState("");
  const [showErrorExplanation, setShowErrorExplanation] = useState(false);

  // Code execution states
  const [selectedLanguage, setSelectedLanguage] = useState("javascript");
  const [stdinInput, setStdinInput] = useState("");
  const [executionOutput, setExecutionOutput] = useState("");
  const [executionError, setExecutionError] = useState("");
  const [isExecuting, setIsExecuting] = useState(false);
  const [executionStatus, setExecutionStatus] = useState("");

  // Chats state
  const [chats, setChats] = useState<ProjectChat[]>([]);
  const [newChatMessage, setNewChatMessage] = useState("");
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Comments state
  const [activeComments, setActiveComments] = useState<FileComment[]>([]);
  const [commentLine, setCommentLine] = useState<number>(1);
  const [newCommentText, setNewCommentText] = useState("");

  // Version histories state
  const [activeVersions, setActiveVersions] = useState<VersionHistory[]>([]);

  // Remote cursor states
  const [remoteCursors, setRemoteCursors] = useState<Record<string, {
    fileId: number;
    cursor: { lineNumber: number; column: number };
    user: { id: number; name: string; photoUrl: string | null; color: string };
  }>>({});

  // Monaco reference
  const editorRef = useRef<any>(null);
  const monacoRef = useRef<Monaco | null>(null);
  const ignoreChangeRef = useRef(false);

  // ==========================================
  // Fetch Directory Structure & Setup
  // ==========================================

  const fetchStructure = async () => {
    try {
      const [foldersRes, filesRes] = await Promise.all([
        api.get(`/projects/${boardId}/folders`),
        api.get(`/projects/${boardId}/files`)
      ]);
      
      if (foldersRes.data?.success) setFoldersList(foldersRes.data.data);
      if (filesRes.data?.success) {
        setFilesList(filesRes.data.data);
        
        // If there are files and we have no active file, open the first one!
        if (filesRes.data.data.length > 0 && !activeFile) {
          handleOpenFile(filesRes.data.data[0]);
        }
      }
    } catch (err) {
      console.error("Error fetching IDE structure:", err);
    }
  };

  useEffect(() => {
    fetchStructure();
    fetchChats();
  }, [boardId]);

  // Expand folder automatically on creation/toggle
  const toggleFolder = (folderId: number) => {
    setExpandedFolders((prev) => ({ ...prev, [folderId]: !prev[folderId] }));
  };

  // ==========================================
  // Open / Close / Save Files
  // ==========================================

  const handleOpenFile = async (file: File) => {
    // Check if tab already exists using safe functional updates
    setOpenTabs((prev) => {
      if (prev.some((t) => t.id === file.id)) return prev;
      return [...prev, file];
    });
    
    setActiveFile(file);
    setEditorValue(file.content);
    setSelectedLanguage(file.language);

    // Fetch full file details (comments & version history)
    try {
      const detailsRes = await api.get(`/files/${file.id}`);
      if (detailsRes.data?.success) {
        const fullFile = detailsRes.data.data;
        setActiveComments(fullFile.comments || []);
        setActiveVersions(fullFile.versions || []);
      }
    } catch (err) {
      console.error("Error getting file detail specifications:", err);
    }
  };

  const handleCloseTab = (fileId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const filtered = openTabs.filter((t) => t.id !== fileId);
    setOpenTabs(filtered);
    if (activeFile?.id === fileId) {
      if (filtered.length > 0) {
        handleOpenFile(filtered[filtered.length - 1]);
      } else {
        setActiveFile(null);
        setEditorValue("");
      }
    }
  };

  const handleSaveContent = async (fileToSave = activeFile, contentToSave = editorValue) => {
    if (!fileToSave) return;
    setIsSaving(true);
    try {
      const response = await api.put(`/files/${fileToSave.id}`, {
        content: contentToSave
      });
      if (response.data?.success) {
        // Update local list
        setFilesList((prev) =>
          prev.map((f) => (f.id === fileToSave.id ? { ...f, content: contentToSave } : f))
        );
        // Refresh detail specification if it matches active file
        if (activeFile?.id === fileToSave.id) {
          setActiveFile({ ...activeFile, content: contentToSave });
        }
      }
    } catch (err) {
      console.error("Error auto-saving file content:", err);
    } finally {
      setIsSaving(false);
    }
  };

  // Auto save file after 1.5 seconds of silence
  useEffect(() => {
    if (!activeFile) return;
    const delayDebounce = setTimeout(() => {
      if (editorValue !== activeFile.content) {
        handleSaveContent(activeFile, editorValue);
      }
    }, 1500);

    return () => clearTimeout(delayDebounce);
  }, [editorValue, activeFile]);

  // ==========================================
  // Collaborative Sockets Sync
  // ==========================================

  useEffect(() => {
    if (!socket || !boardId) return;

    const handleFileEdited = (data: { fileId: number; updatedFile: File; editorId: number }) => {
      // If someone else edited the active file, update it live
      if (activeFile?.id === data.fileId && data.editorId !== dbUser?.id) {
        ignoreChangeRef.current = true;
        setEditorValue(data.updatedFile.content);
        setActiveFile((prev) => (prev ? { ...prev, content: data.updatedFile.content } : null));
        setTimeout(() => { ignoreChangeRef.current = false; }, 50);
      }
      
      // Update the file in the workspace list
      setFilesList((prev) =>
        prev.map((f) => (f.id === data.fileId ? { ...f, content: data.updatedFile.content } : f))
      );
    };

    const handleCursorSync = (data: { socketId: string; fileId: number; cursor: any; user: any }) => {
      if (activeFile?.id === data.fileId) {
        setRemoteCursors((prev) => ({
          ...prev,
          [data.socketId]: {
            fileId: data.fileId,
            cursor: data.cursor,
            user: data.user
          }
        }));
      }
    };

    const handleContentChanged = () => {
      fetchStructure();
    };

    const handleCommentAdded = (data: { fileId: number; comment: FileComment }) => {
      if (activeFile?.id === data.fileId) {
        setActiveComments((prev) => [...prev, data.comment]);
      }
    };

    const handleCommentDeleted = (data: { fileId: number; commentId: number }) => {
      if (activeFile?.id === data.fileId) {
        setActiveComments((prev) => prev.filter((c) => c.id !== data.commentId));
      }
    };

    const handleChatMessage = (msg: ProjectChat) => {
      setChats((prev) => [...prev, msg]);
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
    };

    socket.on("file_edited", handleFileEdited);
    socket.on("cursor_updated", handleCursorSync);
    socket.on("board_content_changed", handleContentChanged);
    socket.on("comment_added", handleCommentAdded);
    socket.on("comment_deleted", handleCommentDeleted);
    socket.on("chat_message_received", handleChatMessage);

    return () => {
      socket.off("file_edited", handleFileEdited);
      socket.off("cursor_updated", handleCursorSync);
      socket.off("board_content_changed", handleContentChanged);
      socket.off("comment_added", handleCommentAdded);
      socket.off("comment_deleted", handleCommentDeleted);
      socket.off("chat_message_received", handleChatMessage);
    };
  }, [socket, activeFile, boardId, dbUser]);

  // Clean remote cursors when switching files
  useEffect(() => {
    setRemoteCursors({});
  }, [activeFile?.id]);

  // Monaco Editor Initializer
  const handleEditorDidMount = (editor: any, monaco: Monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;

    // Listen to selection/cursor position changes
    editor.onDidChangeCursorPosition((e: any) => {
      if (!socket || !activeFile || !dbUser) return;
      socket.emit("cursor_move", {
        boardId,
        fileId: activeFile.id,
        cursor: {
          lineNumber: e.position.lineNumber,
          column: e.position.column
        },
        user: {
          id: dbUser.id,
          name: dbUser.name || dbUser.email.split("@")[0],
          photoUrl: dbUser.photoUrl,
          color: getRandomUserColor(dbUser.id)
        }
      });
    });
  };

  const handleEditorChange = (value: string | undefined) => {
    const val = value || "";
    setEditorValue(val);

    if (ignoreChangeRef.current) return;

    if (socket && activeFile && dbUser) {
      // Send real-time synchronization packet
      socket.emit("code_sync", {
        boardId,
        fileId: activeFile.id,
        content: val,
        editorId: dbUser.id
      });
    }
  };

  // Helpers to assign distinctive stable highlights per collaborator
  const getRandomUserColor = (id: number) => {
    const colors = ["#2563eb", "#16a34a", "#db2777", "#ea580c", "#7c3aed", "#0891b2"];
    return colors[id % colors.length];
  };

  // ==========================================
  // File Explorer Operations (CRUD)
  // ==========================================

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim() || !showCreateInput) return;

    const { type, parentId } = showCreateInput;
    try {
      if (type === "folder") {
        await api.post(`/projects/${boardId}/folders`, {
          name: newItemName.trim(),
          parentId
        });
      } else {
        await api.post(`/projects/${boardId}/files`, {
          name: newItemName.trim(),
          folderId: parentId,
          content: ""
        });
      }
      setNewItemName("");
      setShowCreateInput(null);
      fetchStructure();
    } catch (err) {
      console.error("Error creating directory item:", err);
    }
  };

  const handleDeleteFile = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm("Are you sure you want to delete this file?")) return;
    try {
      await api.delete(`/files/${id}`);
      setOpenTabs((prev) => prev.filter((t) => t.id !== id));
      if (activeFile?.id === id) {
        setActiveFile(null);
        setEditorValue("");
      }
      fetchStructure();
    } catch (err) {
      console.error("Error deleting file:", err);
    }
  };

  const handleDeleteFolder = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm("Are you sure you want to delete this folder and all its contents?")) return;
    try {
      await api.delete(`/folders/${id}`);
      fetchStructure();
    } catch (err) {
      console.error("Error deleting folder:", err);
    }
  };

  // ==========================================
  // Online Code Execution Module
  // ==========================================

  const handleRunCode = async () => {
    if (!activeFile) return;
    setIsExecuting(true);
    setExecutionStatus("Running...");
    setExecutionOutput("");
    setExecutionError("");

    try {
      const response = await api.post("/projects/execute", {
        code: editorValue,
        language: selectedLanguage,
        input: stdinInput
      });

      if (response.data) {
        const { runStatus, output, error } = response.data;
        setExecutionStatus(runStatus);
        setExecutionOutput(output || "");
        setExecutionError(error || "");
      }
    } catch (err: any) {
      console.error("Code execution error:", err);
      setExecutionStatus("Compilation Error");
      setExecutionError(err.response?.data?.error || err.message);
    } finally {
      setIsExecuting(false);
    }
  };

  // ==========================================
  // Collaborative Room Chats
  // ==========================================

  const fetchChats = async () => {
    try {
      const res = await api.get(`/projects/${boardId}/chats`);
      if (res.data?.success) {
        setChats(res.data.data);
        setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
      }
    } catch (err) {
      console.error("Error fetching chats:", err);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChatMessage.trim()) return;
    try {
      await api.post(`/projects/${boardId}/chats`, { message: newChatMessage.trim() });
      setNewChatMessage("");
    } catch (err) {
      console.error("Error sending message:", err);
    }
  };

  // ==========================================
  // File Line Comments annotation
  // ==========================================

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFile || !newCommentText.trim()) return;
    try {
      const res = await api.post(`/files/${activeFile.id}/comments`, {
        content: newCommentText.trim(),
        line: commentLine
      });
      if (res.data?.success) {
        setNewCommentText("");
      }
    } catch (err) {
      console.error("Error posting comment annotation:", err);
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    try {
      await api.delete(`/file-comments/${commentId}`);
    } catch (err) {
      console.error("Error deleting comment annotation:", err);
    }
  };

  // ==========================================
  // Version Snapshots Timeline
  // ==========================================

  const handleCreateSnapshot = async () => {
    if (!activeFile) return;
    try {
      const res = await api.post(`/files/${activeFile.id}/versions`);
      if (res.data?.success) {
        setActiveVersions((prev) => [...prev, res.data.data]);
        alert("File snapshot taken successfully!");
      }
    } catch (err) {
      console.error("Error creating snapshot:", err);
    }
  };

  const handleRestoreSnapshot = async (versionId: number) => {
    if (!activeFile) return;
    if (!window.confirm("Are you sure you want to restore this file to this historical version? This will update the editor live for all connected users.")) return;
    try {
      const res = await api.post(`/files/${activeFile.id}/versions/restore`, { versionId });
      if (res.data?.success) {
        setEditorValue(res.data.data.content);
        setActiveFile({ ...activeFile, content: res.data.data.content });
        alert("Restored version successfully!");
      }
    } catch (err) {
      console.error("Error restoring version snapshot:", err);
    }
  };

  // ==========================================
  // Gemini AI Integration Operations
  // ==========================================

  const handleSendAiChat = async () => {
    if (!aiPrompt.trim()) return;
    const userMsg = aiPrompt.trim();
    setAiPrompt("");
    
    // Append user message
    setAiChatMessages((prev) => [...prev, { role: "user", text: userMsg }]);
    setIsAiLoading(true);

    try {
      const response = await api.post("/ai/chat", {
        prompt: userMsg,
        activeFileCode: activeFile ? editorValue : undefined,
        activeFileName: activeFile ? activeFile.name : undefined,
        history: aiChatMessages.slice(1)
      });

      if (response.data?.success) {
        setAiChatMessages((prev) => [...prev, { role: "model", text: response.data.reply }]);
      } else {
        setAiChatMessages((prev) => [...prev, { role: "model", text: "Error: " + (response.data?.message || "Failed to get AI response") }]);
      }
    } catch (err: any) {
      console.error("AI Chat error:", err);
      const errMsg = err.response?.data?.message || err.message || "Network error. Make sure GEMINI_API_KEY is configured.";
      setAiChatMessages((prev) => [...prev, { role: "model", text: `Error: ${errMsg}` }]);
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleAiRefactor = async () => {
    if (!editorValue) {
      alert("Please open a file with some code first.");
      return;
    }
    if (!aiRefactorInstruction.trim()) {
      alert("Please enter a refactoring instruction.");
      return;
    }

    setIsAiLoading(true);
    setAiRefactoredCode("");
    setAiRefactorExplanation("");

    try {
      const response = await api.post("/ai/refactor", {
        code: editorValue,
        instruction: aiRefactorInstruction,
        language: activeFile?.language || "javascript"
      });

      if (response.data?.success) {
        setAiRefactoredCode(response.data.refactoredCode);
        setAiRefactorExplanation(response.data.explanation);
      } else {
        alert("Refactoring failed: " + (response.data?.message || "Check your API configuration."));
      }
    } catch (err: any) {
      console.error("Refactoring error:", err);
      alert("Refactoring error: " + (err.response?.data?.message || err.message));
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleApplyRefactoredCode = async () => {
    if (!aiRefactoredCode || !activeFile) return;
    try {
      ignoreChangeRef.current = true;
      setEditorValue(aiRefactoredCode);
      setActiveFile((prev) => (prev ? { ...prev, content: aiRefactoredCode } : null));
      await handleSaveContent(activeFile, aiRefactoredCode);
      
      // Also broadcast change to other connected users
      if (socket && dbUser) {
        socket.emit("code_sync", {
          boardId,
          fileId: activeFile.id,
          content: aiRefactoredCode,
          editorId: dbUser.id
        });
      }

      alert("Refactored code applied to editor successfully and saved!");
      // Clear refactored state
      setAiRefactoredCode("");
      setAiRefactorExplanation("");
      setAiRefactorInstruction("");
      setTimeout(() => { ignoreChangeRef.current = false; }, 50);
    } catch (err) {
      console.error("Error applying refactored code:", err);
    }
  };

  const handleExplainError = async () => {
    if (!executionError) return;
    setIsExplainingError(true);
    setAiErrorExplanation("");
    setShowErrorExplanation(true);

    try {
      const response = await api.post("/ai/explain-error", {
        code: editorValue,
        error: executionError,
        language: activeFile?.language || "javascript"
      });

      if (response.data?.success) {
        setAiErrorExplanation(response.data.explanation);
      } else {
        setAiErrorExplanation("Failed to analyze error: " + (response.data?.message || "Unknown error"));
      }
    } catch (err: any) {
      console.error("Error explaining failure:", err);
      setAiErrorExplanation("Error analyzing exception: " + (err.response?.data?.message || err.message));
    } finally {
      setIsExplainingError(false);
    }
  };

  // ==========================================
  // Folder Tree Recursive Renderer
  // ==========================================

  const renderFolderTree = (parentId: number | null, depth = 0) => {
    const currentFolders = foldersList.filter((f) => f.parentId === parentId);
    const currentFiles = filesList.filter((f) => f.folderId === parentId);

    return (
      <div className="space-y-1">
        {currentFolders.map((folder) => {
          const isOpen = expandedFolders[folder.id];
          return (
            <div key={`folder-${folder.id}`} style={{ paddingLeft: `${depth * 8}px` }}>
              <div
                onClick={() => toggleFolder(folder.id)}
                className="group flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-100/80 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  )}
                  {isOpen ? (
                    <FolderOpen className="h-4 w-4 text-amber-500 shrink-0" />
                  ) : (
                    <FolderIcon className="h-4 w-4 text-amber-500 shrink-0" />
                  )}
                  <span className="text-xs font-semibold text-slate-700 truncate">{folder.name}</span>
                </div>
                
                {/* Actions inline */}
                <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1.5 transition-opacity">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowCreateInput({ type: "file", parentId: folder.id });
                    }}
                    title="New File"
                    className="p-0.5 rounded hover:bg-slate-200 text-slate-500 hover:text-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={(e) => handleDeleteFolder(folder.id, e)}
                    title="Delete Folder"
                    className="p-0.5 rounded hover:bg-red-50 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Recursive child render */}
              {isOpen && (
                <div className="mt-0.5 border-l border-slate-200/60 ml-3.5">
                  {/* Create inline form under folder */}
                  {showCreateInput?.parentId === folder.id && (
                    <form
                      onSubmit={handleCreateItem}
                      className="flex items-center gap-1.5 py-1 px-3"
                      style={{ paddingLeft: `${(depth + 1) * 8}px` }}
                    >
                      {showCreateInput.type === "file" ? (
                        <FileCode className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                      ) : (
                        <FolderIcon className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                      )}
                      <input
                        autoFocus
                        type="text"
                        value={newItemName}
                        onChange={(e) => setNewItemName(e.target.value)}
                        placeholder={`New ${showCreateInput.type}...`}
                        className="bg-transparent text-xs text-slate-700 border-b border-blue-500 focus:outline-none w-28 py-0.5"
                      />
                      <button type="submit" className="text-blue-600 p-0.5"><Check className="h-3 w-3" /></button>
                      <button onClick={() => setShowCreateInput(null)} className="text-slate-400 p-0.5"><X className="h-3 w-3" /></button>
                    </form>
                  )}
                  {renderFolderTree(folder.id, depth + 1)}
                </div>
              )}
            </div>
          );
        })}

        {currentFiles.map((file) => {
          const isActive = activeFile?.id === file.id;
          return (
            <div
              key={`file-${file.id}`}
              onClick={() => handleOpenFile(file)}
              className={`group flex items-center justify-between px-2 py-1.5 rounded-lg cursor-pointer transition-colors ${
                isActive
                  ? "bg-blue-50 text-blue-600 font-semibold border border-blue-100/40"
                  : "hover:bg-slate-100 text-slate-600 hover:text-slate-950"
              }`}
              style={{ paddingLeft: `${(depth + 1) * 8}px` }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <FileCode className={`h-4 w-4 shrink-0 ${isActive ? "text-blue-600" : "text-slate-400"}`} />
                <span className="text-xs truncate">{file.name}</span>
              </div>
              <button
                onClick={(e) => handleDeleteFile(file.id, e)}
                title="Delete File"
                className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-red-50 text-slate-400 hover:text-red-600 transition-all shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="flex-1 flex overflow-hidden bg-slate-900 border-t border-slate-800">
      
      {/* ==========================================
          LEFT SIDEBAR: FILE EXPLORER (240px)
         ========================================== */}
      <aside className="w-60 bg-slate-900 border-r border-slate-800 flex flex-col shrink-0 text-slate-300">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">File Explorer</span>
          <div className="flex gap-1.5">
            <button
              onClick={() => setShowCreateInput({ type: "file", parentId: null })}
              title="Add File"
              className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-slate-200 transition-colors"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              onClick={() => setShowCreateInput({ type: "folder", parentId: null })}
              title="Add Folder"
              className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-slate-200 transition-colors"
            >
              <FolderIcon className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* File Tree List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-1">
          {/* Root Inline Create Form */}
          {showCreateInput?.parentId === null && (
            <form onSubmit={handleCreateItem} className="flex items-center gap-1.5 py-1.5 px-2 bg-slate-800/50 rounded-lg">
              {showCreateInput.type === "file" ? (
                <FileCode className="h-3.5 w-3.5 text-blue-400" />
              ) : (
                <FolderIcon className="h-3.5 w-3.5 text-amber-400" />
              )}
              <input
                autoFocus
                type="text"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                placeholder={`New ${showCreateInput.type}...`}
                className="bg-transparent text-xs text-slate-200 border-b border-blue-500 focus:outline-none w-28 py-0.5"
              />
              <button type="submit" className="text-blue-400 p-0.5"><Check className="h-3 w-3" /></button>
              <button onClick={() => setShowCreateInput(null)} className="text-slate-400 p-0.5"><X className="h-3 w-3" /></button>
            </form>
          )}

          {renderFolderTree(null, 0)}

          {filesList.length === 0 && foldersList.length === 0 && (
            <div className="text-center py-8 text-xs text-slate-500">
              Project is empty. Create a file to begin coding!
            </div>
          )}
        </div>

        {/* Collaborators Online Indicator in Project */}
        <div className="p-3 border-t border-slate-800 bg-slate-950/40">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 mb-2">
            <span className="flex items-center gap-1"><Users className="h-3 w-3 text-blue-500" /> ACTIVE COLLABORATORS</span>
            <span className="h-2 w-2 rounded-full bg-green-500 animate-pulse"></span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(Object.values(remoteCursors) as any[]).map((rc, idx) => (
              <div
                key={`collab-${idx}`}
                title={`${rc.user.name} is currently editing a file`}
                className="flex items-center gap-1 bg-slate-800/80 px-2 py-0.5 rounded-full border border-slate-700/50 text-[10px]"
              >
                {rc.user.photoUrl ? (
                  <img src={rc.user.photoUrl} alt="" className="h-3.5 w-3.5 rounded-full object-cover" />
                ) : (
                  <div className="h-3.5 w-3.5 rounded-full bg-slate-600 flex items-center justify-center text-[8px] font-semibold">
                    {rc.user.name.charAt(0)}
                  </div>
                )}
                <span className="text-slate-300 truncate max-w-[60px]">{rc.user.name}</span>
              </div>
            ))}
            {Object.keys(remoteCursors).length === 0 && (
              <span className="text-[10px] text-slate-500 italic">No other users editing active file</span>
            )}
          </div>
        </div>
      </aside>

      {/* ==========================================
          CENTER AREA: TABS + MONACO + RUN PANEL
         ========================================== */}
      <section className="flex-1 flex flex-col overflow-hidden bg-slate-950">
        {/* Tabs Row */}
        <div className="h-10 bg-slate-900 border-b border-slate-800 flex items-center px-2 overflow-x-auto shrink-0 select-none">
          {openTabs.map((tab) => {
            const isActive = activeFile?.id === tab.id;
            return (
              <button
                key={`tab-${tab.id}`}
                onClick={() => handleOpenFile(tab)}
                className={`h-full px-4 flex items-center gap-2 text-xs border-r border-slate-800 transition-all ${
                  isActive
                    ? "bg-slate-950 text-slate-100 border-t-2 border-t-blue-500 font-semibold"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"
                }`}
              >
                <FileCode className="h-3.5 w-3.5 text-blue-400" />
                <span>{tab.name}</span>
                <X
                  onClick={(e) => handleCloseTab(tab.id, e)}
                  className="h-3 w-3 hover:bg-slate-700 rounded-full text-slate-500 hover:text-slate-200 transition-colors ml-1 p-0.5"
                />
              </button>
            );
          })}
          {openTabs.length === 0 && (
            <div className="text-xs text-slate-500 px-4 italic">No open files</div>
          )}
        </div>

        {/* Monaco Editor Container */}
        <div className="flex-1 relative">
          {activeFile ? (
            <div className="w-full h-full">
              <Editor
                height="100%"
                language={selectedLanguage}
                value={editorValue}
                theme="vs-dark"
                onChange={handleEditorChange}
                onMount={handleEditorDidMount}
                options={{
                  fontSize: 13,
                  fontFamily: '"Fira Code", "JetBrains Mono", monospace',
                  minimap: { enabled: true },
                  wordWrap: "on",
                  lineNumbers: "on",
                  scrollbar: {
                    vertical: "visible",
                    horizontal: "visible"
                  },
                  automaticLayout: true,
                  tabSize: 2,
                  insertSpaces: true
                }}
              />

              {/* Cursor Presence Flag Overlay (simulated status indicator of collaborator typing) */}
              {(Object.values(remoteCursors) as any[]).map((rc, idx) => {
                if (rc.fileId !== activeFile.id) return null;
                return (
                  <div
                    key={`remote-flag-${idx}`}
                    className="absolute top-2 right-2 flex items-center gap-1.5 bg-slate-900/90 text-white border border-slate-700 px-2 py-1 rounded-md shadow-lg text-[10px] select-none pointer-events-none opacity-80"
                  >
                    <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: rc.user.color }} />
                    <span>{rc.user.name} is on line {rc.cursor.lineNumber}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-center p-8 select-none">
              <FileCode className="h-12 w-12 text-slate-700 mb-3" />
              <h3 className="text-sm font-semibold text-slate-300">No File Active</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-xs">
                Select or create a file from the file explorer sidebar to start collaborative coding!
              </p>
            </div>
          )}
        </div>

        {/* Bottom Interactive Console Panel */}
        <div className="h-48 bg-slate-950 border-t border-slate-800 flex flex-col overflow-hidden shrink-0">
          <div className="h-9 bg-slate-900 border-b border-slate-800 px-4 flex items-center justify-between shrink-0">
            <div className="flex gap-4">
              <button
                onClick={() => setActiveBottomTab("terminal")}
                className={`text-xs font-bold py-2 border-b-2 transition-all ${
                  activeBottomTab === "terminal" ? "border-blue-500 text-blue-400" : "border-transparent text-slate-400 hover:text-slate-200"
                }`}
              >
                <span className="flex items-center gap-1.5"><Terminal className="h-3.5 w-3.5" /> Output Console</span>
              </button>
              <button
                onClick={() => setActiveBottomTab("input")}
                className={`text-xs font-bold py-2 border-b-2 transition-all ${
                  activeBottomTab === "input" ? "border-blue-500 text-blue-400" : "border-transparent text-slate-400 hover:text-slate-200"
                }`}
              >
                <span>Standard Input (stdin)</span>
              </button>
            </div>

            {/* Language Compiler selector & Execution trigger button */}
            <div className="flex items-center gap-3">
              <select
                value={selectedLanguage}
                onChange={(e) => setSelectedLanguage(e.target.value)}
                className="bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-200 px-2.5 py-1 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
              >
                <option value="javascript">JavaScript (Node.js)</option>
                <option value="python">Python 3</option>
                <option value="cpp">C++ (g++)</option>
                <option value="c">C (gcc)</option>
                <option value="java">Java 17</option>
              </select>

              <button
                disabled={isExecuting || !activeFile}
                onClick={handleRunCode}
                className={`px-3 py-1 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-800 disabled:text-slate-600 hover:scale-[1.02] text-white rounded-md text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer`}
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>{isExecuting ? "Running..." : "Run"}</span>
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 font-mono text-xs">
            {activeBottomTab === "terminal" ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[10px] text-slate-500 border-b border-slate-900 pb-1 mb-2">
                  <span>RUN REPL PROCESS INDICATOR</span>
                  <span className={`font-semibold ${executionStatus === "Completed" ? "text-green-500" : "text-yellow-500"}`}>{executionStatus || "Idle"}</span>
                </div>
                
                {executionOutput && (
                  <pre className="text-green-400 whitespace-pre-wrap">{executionOutput}</pre>
                )}
                {executionError && (
                  <div className="p-3.5 bg-red-950/20 border border-red-900/30 rounded-lg space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1 text-red-400 font-semibold text-[10px] select-none">
                        <AlertCircle className="h-3.5 w-3.5" /> EXECUTION THROWN EXCEPTION:
                      </span>
                      <button
                        onClick={handleExplainError}
                        className="flex items-center gap-1 px-2.5 py-1 bg-purple-900/30 hover:bg-purple-900/50 text-[10px] font-bold text-purple-300 border border-purple-800/40 rounded transition-colors cursor-pointer select-none"
                      >
                        <Sparkles className="h-3 w-3" /> Explain with Gemini
                      </button>
                    </div>
                    <pre className="text-red-300 whitespace-pre-wrap">{executionError}</pre>
                  </div>
                )}

                {showErrorExplanation && (
                  <div className="p-3.5 bg-purple-950/15 border border-purple-900/30 rounded-lg space-y-2 mt-2">
                    <div className="flex items-center justify-between border-b border-purple-900/20 pb-1.5">
                      <span className="flex items-center gap-1.5 text-purple-400 font-bold text-[10px] select-none">
                        <Bot className="h-3.5 w-3.5 animate-pulse" /> Gemini Error Analysis:
                      </span>
                      <button
                        onClick={() => setShowErrorExplanation(false)}
                        className="text-slate-500 hover:text-slate-300 text-[10px] font-semibold cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                    {isExplainingError ? (
                      <div className="flex items-center gap-2 text-slate-400 text-xs py-2 select-none">
                        <span className="h-1.5 w-1.5 rounded-full bg-purple-500 animate-ping"></span>
                        <span>Gemini is diagnosing the exception...</span>
                      </div>
                    ) : (
                      <div className="text-slate-300 text-[11px] leading-relaxed whitespace-pre-wrap p-1 font-sans">
                        {aiErrorExplanation}
                      </div>
                    )}
                  </div>
                )}
                {!executionOutput && !executionError && !isExecuting && (
                  <span className="text-slate-600 italic">Click "Run" above to compile and execute active file live...</span>
                )}
                {isExecuting && (
                  <div className="flex items-center gap-2 text-slate-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-ping"></span>
                    <span>Spinning up Docker container playground sandbox execution session...</span>
                  </div>
                )}
              </div>
            ) : (
              <textarea
                value={stdinInput}
                onChange={(e) => setStdinInput(e.target.value)}
                placeholder="Specify standard inputs (stdin) for code scanner process here..."
                className="w-full h-full bg-slate-950 text-slate-300 resize-none border-0 focus:outline-none placeholder-slate-600 text-xs"
              />
            )}
          </div>
        </div>
      </section>

      {/* ==========================================
          RIGHT PANEL: COLLABORATIVE UTILITIES Drawer (260px)
         ========================================== */}
      <aside className="w-64 bg-slate-900 border-l border-slate-800 flex flex-col shrink-0 text-slate-300">
        {/* Right drawer tabs selector */}
        <div className="h-10 bg-slate-900 border-b border-slate-800 flex items-center justify-around px-1 shrink-0 select-none">
          <button
            onClick={() => setActiveRightTab("ai")}
            className={`p-2 transition-all ${activeRightTab === "ai" ? "text-purple-400" : "text-slate-400 hover:text-slate-200"}`}
            title="Gemini Copilot"
          >
            <Sparkles className="h-4 w-4" />
          </button>
          <button
            onClick={() => setActiveRightTab("chat")}
            className={`p-2 transition-all ${activeRightTab === "chat" ? "text-blue-500" : "text-slate-400 hover:text-slate-200"}`}
            title="Project Chat"
          >
            <MessageSquare className="h-4 w-4" />
          </button>
          <button
            onClick={() => setActiveRightTab("comments")}
            className={`p-2 transition-all ${activeRightTab === "comments" ? "text-blue-500" : "text-slate-400 hover:text-slate-200"}`}
            title="Line Annotations"
          >
            <FileText className="h-4 w-4" />
          </button>
          <button
            onClick={() => setActiveRightTab("versions")}
            className={`p-2 transition-all ${activeRightTab === "versions" ? "text-blue-500" : "text-slate-400 hover:text-slate-200"}`}
            title="Version Snapshots"
          >
            <History className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Body contents */}
        <div className="flex-1 flex flex-col overflow-hidden p-4">
          
          {/* A. Integrated Workspace Team Chat */}
          {activeRightTab === "chat" && (
            <div className="flex-1 flex flex-col overflow-hidden">
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-3 block">Room Chat</span>
              <div className="flex-1 overflow-y-auto space-y-3 pr-1 mb-3">
                {chats.map((c) => {
                  const isMe = c.userId === dbUser?.id;
                  return (
                    <div key={`chat-${c.id}`} className={`flex gap-2 ${isMe ? "justify-end" : "justify-start"}`}>
                      <div className={`max-w-[85%] rounded-lg px-3 py-1.5 text-xs ${isMe ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-200"}`}>
                        <div className="flex justify-between items-center gap-4 text-[9px] opacity-70 font-semibold mb-0.5">
                          <span>{isMe ? "You" : c.user.name || c.user.email.split("@")[0]}</span>
                          <span>{new Date(c.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                        <p className="leading-normal break-words">{c.message}</p>
                      </div>
                    </div>
                  );
                })}
                <div ref={chatEndRef} />
              </div>
              <form onSubmit={handleSendChat} className="relative mt-auto shrink-0">
                <input
                  type="text"
                  value={newChatMessage}
                  onChange={(e) => setNewChatMessage(e.target.value)}
                  placeholder="Type message to room..."
                  className="w-full bg-slate-800 text-xs rounded-lg pl-3 pr-9 py-2 border border-slate-700 text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                <button type="submit" className="absolute right-1.5 top-1.5 p-1 hover:bg-slate-700 rounded-md text-blue-500">
                  <Send className="h-3.5 w-3.5 fill-current" />
                </button>
              </form>
            </div>
          )}

          {/* B. File-level Annotations / Comments */}
          {activeRightTab === "comments" && (
            <div className="flex-1 flex flex-col overflow-hidden">
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2 block">Line Annotations</span>
              {activeFile ? (
                <>
                  <div className="flex-1 overflow-y-auto space-y-3 pr-1 mb-4">
                    {activeComments.map((com) => {
                      const isCreator = com.userId === dbUser?.id;
                      return (
                        <div key={`com-${com.id}`} className="bg-slate-850 border border-slate-800 p-2.5 rounded-lg space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span className="bg-slate-800 px-1.5 py-0.5 rounded font-mono text-blue-400 font-bold">Line {com.line}</span>
                            <div className="flex items-center gap-1">
                              <span>{com.user.name || "User"}</span>
                              {isCreator && (
                                <button onClick={() => handleDeleteComment(com.id)} className="text-slate-500 hover:text-red-500 p-0.5 rounded">
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="text-xs text-slate-200 font-medium leading-normal break-words">{com.content}</p>
                        </div>
                      );
                    })}
                    {activeComments.length === 0 && (
                      <span className="text-xs text-slate-500 italic block text-center py-6">No annotations posted yet.</span>
                    )}
                  </div>

                  {/* Add Annotation form */}
                  <form onSubmit={handleAddComment} className="border-t border-slate-800 pt-3 space-y-2 mt-auto shrink-0">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[10px] font-bold text-slate-500 uppercase">Target Line</label>
                      <input
                        type="number"
                        min="1"
                        value={commentLine}
                        onChange={(e) => setCommentLine(parseInt(e.target.value) || 1)}
                        className="bg-slate-800 border border-slate-700 text-xs text-slate-200 px-2 py-1 rounded w-16 text-center"
                      />
                    </div>
                    <textarea
                      required
                      value={newCommentText}
                      onChange={(e) => setNewCommentText(e.target.value)}
                      placeholder="Type comment details..."
                      className="w-full bg-slate-800 border border-slate-700 rounded p-2 text-xs text-slate-200 placeholder-slate-500 h-16 resize-none focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                    <button type="submit" className="w-full py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-bold transition-all">
                      Attach Annotation
                    </button>
                  </form>
                </>
              ) : (
                <span className="text-xs text-slate-500 italic block text-center py-6">Activate a file to manage comments</span>
              )}
            </div>
          )}

          {/* C. Version History History */}
          {activeRightTab === "versions" && (
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="flex items-center justify-between mb-3 shrink-0">
                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">File Version Snapshots</span>
                <button
                  disabled={!activeFile}
                  onClick={handleCreateSnapshot}
                  className="px-2 py-1 bg-slate-800 hover:bg-slate-750 text-xs font-bold text-slate-200 rounded flex items-center gap-1 border border-slate-700"
                >
                  <Save className="h-3 w-3" /> Snapshot
                </button>
              </div>

              {activeFile ? (
                <div className="flex-1 overflow-y-auto space-y-3.5 pr-1">
                  {activeVersions.map((ver) => (
                    <div key={`ver-${ver.id}`} className="bg-slate-850 border border-slate-800/80 p-2.5 rounded-lg space-y-2">
                      <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-semibold">
                        <Clock className="h-3.5 w-3.5 text-blue-500" />
                        <span>{new Date(ver.createdAt).toLocaleString()}</span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-500">
                        <span>Taken by: {ver.creator.name || "Member"}</span>
                        <button
                          onClick={() => handleRestoreSnapshot(ver.id)}
                          className="px-2 py-0.5 bg-blue-600/20 hover:bg-blue-600 text-blue-400 hover:text-white rounded border border-blue-500/20 text-[9px] font-bold transition-all"
                        >
                          Restore
                        </button>
                      </div>
                    </div>
                  ))}
                  {activeVersions.length === 0 && (
                    <span className="text-xs text-slate-500 italic block text-center py-6">No snapshots saved. Save a backup copy!</span>
                  )}
                </div>
              ) : (
                <span className="text-xs text-slate-500 italic block text-center py-6">Activate a file to backup versions</span>
              )}
            </div>
          )}

          {/* D. Gemini AI Copilot */}
          {activeRightTab === "ai" && (
            <div className="flex-1 flex flex-col overflow-hidden">
              {/* Header Mode Selector */}
              <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-3 shrink-0">
                <span className="text-[10px] font-bold uppercase tracking-widest text-purple-400 flex items-center gap-1 select-none">
                  <Bot className="h-3.5 w-3.5 animate-pulse" /> Gemini Copilot
                </span>
                
                <div className="flex bg-slate-950 p-0.5 rounded-md border border-slate-800">
                  <button
                    onClick={() => setAiMode("chat")}
                    className={`px-2 py-0.5 rounded-sm text-[10px] font-bold transition-all cursor-pointer ${
                      aiMode === "chat" ? "bg-purple-600 text-white" : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Chat
                  </button>
                  <button
                    onClick={() => setAiMode("refactor")}
                    className={`px-2 py-0.5 rounded-sm text-[10px] font-bold transition-all cursor-pointer ${
                      aiMode === "refactor" ? "bg-purple-600 text-white" : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Refactor
                  </button>
                </div>
              </div>

              {/* Chat Mode */}
              {aiMode === "chat" && (
                <div className="flex-1 flex flex-col overflow-hidden">
                  {/* File Context Indicator */}
                  <div className="px-2 py-1 bg-slate-950 border border-slate-800/60 rounded-md text-[9px] text-slate-400 font-medium mb-2 shrink-0 truncate">
                    {activeFile ? (
                      <span className="flex items-center gap-1">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                        Context: <strong className="text-slate-200">{activeFile.name}</strong>
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-slate-500">
                        <span className="h-1.5 w-1.5 rounded-full bg-slate-600"></span>
                        No active file context (open a file)
                      </span>
                    )}
                  </div>

                  {/* Messages list */}
                  <div className="flex-1 overflow-y-auto space-y-3 pr-1 mb-2">
                    {aiChatMessages.map((msg, idx) => (
                      <div
                        key={`ai-msg-${idx}`}
                        className={`flex flex-col gap-1 max-w-[90%] ${
                          msg.role === "user" ? "self-end ml-auto items-end" : "self-start mr-auto items-start"
                        }`}
                      >
                        <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 select-none">
                          {msg.role === "user" ? "You" : "Gemini"}
                        </span>
                        <div
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] leading-relaxed break-words whitespace-pre-wrap ${
                            msg.role === "user"
                              ? "bg-purple-600 text-white rounded-tr-none shadow-sm shadow-purple-500/20"
                              : "bg-slate-850 border border-slate-800 text-slate-200 rounded-tl-none"
                          }`}
                        >
                          {msg.text}
                        </div>
                      </div>
                    ))}
                    {isAiLoading && (
                      <div className="flex items-center gap-2 self-start mr-auto p-1.5 bg-slate-850 border border-slate-800 rounded-lg text-xs text-slate-400">
                        <span className="h-1.5 w-1.5 rounded-full bg-purple-500 animate-pulse"></span>
                        <span>Thinking...</span>
                      </div>
                    )}
                  </div>

                  {/* Chat input form */}
                  <div className="border-t border-slate-800 pt-2 shrink-0">
                    <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-md p-1">
                      <input
                        type="text"
                        value={aiPrompt}
                        onChange={(e) => setAiPrompt(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && handleSendAiChat()}
                        placeholder="Ask about active code..."
                        className="flex-1 bg-transparent text-xs text-slate-200 px-2 py-1 focus:outline-none placeholder-slate-600"
                        disabled={isAiLoading}
                      />
                      <button
                        onClick={handleSendAiChat}
                        disabled={isAiLoading || !aiPrompt.trim()}
                        className="p-1 rounded bg-purple-600 hover:bg-purple-700 text-white disabled:bg-slate-800 disabled:text-slate-600 transition-colors cursor-pointer"
                      >
                        <Send className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Refactor Mode */}
              {aiMode === "refactor" && (
                <div className="flex-1 flex flex-col overflow-hidden">
                  {!aiRefactoredCode ? (
                    <div className="flex-1 flex flex-col justify-between">
                      <div className="space-y-3">
                        <p className="text-[10px] text-slate-400 leading-relaxed">
                          Describe modifications you want to apply to the active file (e.g., add comments, optimize speed, write a test suite).
                        </p>
                        
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Instructions</label>
                          <textarea
                            value={aiRefactorInstruction}
                            onChange={(e) => setAiRefactorInstruction(e.target.value)}
                            placeholder="e.g. Add typing definitions and error boundaries to this module..."
                            className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-xs text-slate-200 placeholder-slate-600 h-28 resize-none focus:outline-none focus:ring-1 focus:ring-purple-500"
                            disabled={isAiLoading}
                          />
                        </div>
                      </div>

                      <button
                        onClick={handleAiRefactor}
                        disabled={isAiLoading || !activeFile || !aiRefactorInstruction.trim()}
                        className="w-full py-1.5 bg-purple-600 hover:bg-purple-700 disabled:bg-slate-800 disabled:text-slate-600 text-white rounded text-xs font-bold transition-all flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        {isAiLoading ? (
                          <>
                            <span className="h-2 w-2 rounded-full bg-white animate-ping"></span>
                            Refactoring...
                          </>
                        ) : (
                          <>
                            <Wand2 className="h-3.5 w-3.5" />
                            Refactor Code
                          </>
                        )}
                      </button>
                    </div>
                  ) : (
                    <div className="flex-1 flex flex-col overflow-hidden">
                      <div className="flex-1 overflow-y-auto space-y-3.5 pr-1 mb-2">
                        {/* Summary of changes */}
                        <div className="space-y-1">
                          <span className="text-[9px] font-bold text-purple-400 uppercase tracking-widest">Gemini Explanation</span>
                          <div className="bg-slate-850 border border-slate-800 rounded-lg p-2.5 text-[11px] text-slate-300 leading-relaxed max-h-36 overflow-y-auto whitespace-pre-wrap">
                            {aiRefactorExplanation}
                          </div>
                        </div>

                        {/* Refactored code preview */}
                        <div className="space-y-1">
                          <span className="text-[9px] font-bold text-purple-400 uppercase tracking-widest">Code Preview</span>
                          <div className="bg-slate-950 border border-slate-850 rounded-lg p-2 text-[10px] font-mono text-slate-200 overflow-x-auto max-h-40 whitespace-pre">
                            {aiRefactoredCode}
                          </div>
                        </div>
                      </div>

                      {/* Apply Actions */}
                      <div className="flex gap-2 shrink-0 pt-2 border-t border-slate-800">
                        <button
                          onClick={() => {
                            setAiRefactoredCode("");
                            setAiRefactorExplanation("");
                          }}
                          className="flex-1 py-1.5 bg-slate-850 hover:bg-slate-800 text-slate-300 rounded text-xs font-bold transition-all border border-slate-700 cursor-pointer"
                        >
                          Discard
                        </button>
                        <button
                          onClick={handleApplyRefactoredCode}
                          className="flex-1 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" /> Apply Code
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

        </div>
      </aside>

    </div>
  );
}
