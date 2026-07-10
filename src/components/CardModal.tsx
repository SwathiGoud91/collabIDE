import React, { useState, useEffect } from "react";
import {
  X,
  Calendar,
  AlignLeft,
  Paperclip,
  MessageSquare,
  History,
  Trash2,
  Plus,
  UserPlus,
  Tag,
  Clock,
  ExternalLink,
} from "lucide-react";
import { Card, User, Comment, Attachment, Activity, WorkspaceMember } from "../types.ts";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useSocket } from "../contexts/SocketContext.tsx";
import { api } from "../services/api.ts";

interface CardModalProps {
  cardId: number;
  workspaceMembers: WorkspaceMember[];
  onClose: () => void;
  onRefreshBoard: () => void;
}

export default function CardModal({
  cardId,
  workspaceMembers,
  onClose,
  onRefreshBoard,
}: CardModalProps) {
  const { dbUser } = useAuth();
  const { socket } = useSocket();
  const [card, setCard] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);

  // Edit states
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [title, setTitle] = useState("");
  const [isEditingDesc, setIsEditingDesc] = useState(false);
  const [desc, setDesc] = useState("");
  const [priority, setPriority] = useState("medium");
  const [dueDate, setDueDate] = useState("");

  // Tag list state
  const [newTag, setNewTag] = useState("");
  const [showTagInput, setShowTagInput] = useState(false);

  // Comment state
  const [commentContent, setCommentContent] = useState("");

  // Attachment state
  const [showAttachForm, setShowAttachForm] = useState(false);
  const [attachName, setAttachName] = useState("");
  const [attachUrl, setAttachUrl] = useState("");

  const fetchCardDetails = async () => {
    try {
      const response = await api.get(`/cards/${cardId}`);
      if (response.data?.success) {
        const data = response.data.data;
        setCard(data);
        setTitle(data.title);
        setDesc(data.description || "");
        setPriority(data.priority);
        setDueDate(data.dueDate || "");
      }
    } catch (err) {
      console.error("Error fetching card details:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCardDetails();
  }, [cardId]);

  // Subscribe to real-time updates for this card's comments and activities
  useEffect(() => {
    if (socket && card) {
      const handleCommentAdded = (data: { cardId: number; comment: Comment }) => {
        if (data.cardId === cardId) {
          setCard((prev: any) => {
            if (!prev) return prev;
            return {
              ...prev,
              comments: [data.comment, ...prev.comments],
            };
          });
        }
      };

      const handleCommentDeleted = (data: { cardId: number; commentId: number }) => {
        if (data.cardId === cardId) {
          setCard((prev: any) => {
            if (!prev) return prev;
            return {
              ...prev,
              comments: prev.comments.filter((c: any) => c.id !== data.commentId),
            };
          });
        }
      };

      const handleAssignmentsUpdated = (data: { cardId: number; assignments: User[] }) => {
        if (data.cardId === cardId) {
          setCard((prev: any) => {
            if (!prev) return prev;
            return {
              ...prev,
              assignments: data.assignments,
            };
          });
        }
      };

      const handleAttachmentAdded = (data: { cardId: number; attachment: Attachment }) => {
        if (data.cardId === cardId) {
          setCard((prev: any) => {
            if (!prev) return prev;
            return {
              ...prev,
              attachments: [...prev.attachments, data.attachment],
            };
          });
        }
      };

      const handleAttachmentDeleted = (data: { cardId: number; attachmentId: number }) => {
        if (data.cardId === cardId) {
          setCard((prev: any) => {
            if (!prev) return prev;
            return {
              ...prev,
              attachments: prev.attachments.filter((a: any) => a.id !== data.attachmentId),
            };
          });
        }
      };

      const handleActivityLogged = (act: Activity) => {
        if (act.cardId === cardId) {
          setCard((prev: any) => {
            if (!prev) return prev;
            return {
              ...prev,
              activities: [act, ...prev.activities],
            };
          });
        }
      };

      socket.on("comment_added", handleCommentAdded);
      socket.on("comment_deleted", handleCommentDeleted);
      socket.on("card_assignments_updated", handleAssignmentsUpdated);
      socket.on("attachment_added", handleAttachmentAdded);
      socket.on("attachment_deleted", handleAttachmentDeleted);
      socket.on("activity_logged", handleActivityLogged);

      return () => {
        socket.off("comment_added", handleCommentAdded);
        socket.off("comment_deleted", handleCommentDeleted);
        socket.off("card_assignments_updated", handleAssignmentsUpdated);
        socket.off("attachment_added", handleAttachmentAdded);
        socket.off("attachment_deleted", handleAttachmentDeleted);
        socket.off("activity_logged", handleActivityLogged);
      };
    }
  }, [socket, card, cardId]);

  const handleUpdateCard = async (fields: any) => {
    try {
      const response = await api.put(`/cards/${cardId}`, fields);
      if (response.data?.success) {
        setCard((prev: any) => ({ ...prev, ...response.data.data }));
        onRefreshBoard();
      }
    } catch (err) {
      console.error("Error updating card:", err);
    }
  };

  const handleAddTag = () => {
    if (!newTag.trim()) return;
    const currentLabels = card.labels || [];
    if (!currentLabels.includes(newTag.trim())) {
      const updated = [...currentLabels, newTag.trim()];
      handleUpdateCard({ labels: updated });
    }
    setNewTag("");
    setShowTagInput(false);
  };

  const handleRemoveTag = (tag: string) => {
    const updated = (card.labels || []).filter((l: string) => l !== tag);
    handleUpdateCard({ labels: updated });
  };

  const handleToggleAssignment = async (targetUserId: number) => {
    try {
      await api.post(`/cards/${cardId}/assign`, { targetUserId });
      onRefreshBoard();
    } catch (err) {
      console.error("Error assigning user:", err);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentContent.trim()) return;

    try {
      await api.post(`/cards/${cardId}/comments`, { content: commentContent.trim() });
      setCommentContent("");
    } catch (err) {
      console.error("Error adding comment:", err);
    }
  };

  const handleDeleteComment = async (id: number) => {
    if (!window.confirm("Are you sure you want to delete this comment?")) return;
    try {
      await api.delete(`/comments/${id}`);
    } catch (err) {
      console.error("Error deleting comment:", err);
    }
  };

  const handleAddAttachment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attachName.trim() || !attachUrl.trim()) return;

    try {
      await api.post(`/cards/${cardId}/attachments`, {
        name: attachName.trim(),
        url: attachUrl.trim(),
      });
      setAttachName("");
      setAttachUrl("");
      setShowAttachForm(false);
      onRefreshBoard();
    } catch (err) {
      console.error("Error adding attachment:", err);
    }
  };

  const handleDeleteAttachment = async (id: number) => {
    if (!window.confirm("Are you sure you want to delete this attachment?")) return;
    try {
      await api.delete(`/attachments/${id}`);
      onRefreshBoard();
    } catch (err) {
      console.error("Error deleting attachment:", err);
    }
  };

  const handleDeleteCard = async () => {
    if (!window.confirm("Are you absolutely sure you want to delete this card?")) return;
    try {
      await api.delete(`/cards/${cardId}`);
      onClose();
      onRefreshBoard();
    } catch (err) {
      console.error("Error deleting card:", err);
    }
  };

  if (loading) {
    return (
      <div className="fixed inset-0 bg-black/40 backdrop-blur-xs flex items-center justify-center z-50">
        <div className="bg-white p-8 rounded-xl flex flex-col items-center gap-3">
          <div className="animate-spin h-6 w-6 border-2 border-blue-600 border-t-transparent rounded-full" />
          <span className="text-xs text-slate-400 font-medium">Loading task details...</span>
        </div>
      </div>
    );
  }

  if (!card) return null;

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl h-[88vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        
        {/* Header bar */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/50">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold text-blue-600 uppercase bg-blue-50 border border-blue-100/50 px-2.5 py-0.5 rounded-full tracking-wider">
              Task Details
            </span>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1.5 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Content canvas */}
        <div className="flex-1 overflow-y-auto flex divide-x divide-slate-100">
          {/* Left panel: Info & comments */}
          <div className="flex-1 p-6 space-y-6">
            
            {/* Task Title */}
            <div className="space-y-1.5">
              {isEditingTitle ? (
                <input
                  type="text"
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onBlur={() => {
                    setIsEditingTitle(false);
                    if (title.trim() && title.trim() !== card.title) {
                      handleUpdateCard({ title: title.trim() });
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      setIsEditingTitle(false);
                      if (title.trim() && title.trim() !== card.title) {
                        handleUpdateCard({ title: title.trim() });
                      }
                    }
                  }}
                  className="text-lg font-bold text-slate-800 border-b border-blue-500 focus:outline-none w-full pb-0.5"
                />
              ) : (
                <h2
                  onClick={() => setIsEditingTitle(true)}
                  className="text-lg font-bold text-slate-800 tracking-tight hover:bg-slate-50 px-2 -ml-2 py-0.5 rounded-lg cursor-pointer transition-colors"
                >
                  {card.title}
                </h2>
              )}
            </div>

            {/* Description Editor */}
            <div className="space-y-2">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <AlignLeft className="h-3.5 w-3.5" />
                Description
              </label>
              {isEditingDesc ? (
                <div className="space-y-2">
                  <textarea
                    autoFocus
                    placeholder="Describe this task in detail..."
                    value={desc}
                    onChange={(e) => setDesc(e.target.value)}
                    className="w-full border border-slate-200 rounded-lg p-3 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none h-32 resize-none"
                  />
                  <div className="flex gap-2 justify-end">
                    <button
                      onClick={() => {
                        setIsEditingDesc(false);
                        handleUpdateCard({ description: desc.trim() || null });
                      }}
                      className="px-3.5 py-1.5 text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg shadow-sm"
                    >
                      Save description
                    </button>
                    <button
                      onClick={() => {
                        setIsEditingDesc(false);
                        setDesc(card.description || "");
                      }}
                      className="px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-100 rounded-lg font-semibold"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onClick={() => setIsEditingDesc(true)}
                  className="border border-transparent hover:border-slate-200/50 hover:bg-slate-50/50 p-3 -mx-3 rounded-xl cursor-pointer transition-all"
                >
                  {card.description ? (
                    <p className="text-xs text-slate-600 leading-relaxed white-space-pre-wrap">
                      {card.description}
                    </p>
                  ) : (
                    <span className="text-xs text-slate-400 italic">
                      Add a detailed description to guide teammates...
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Attachments Section */}
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Paperclip className="h-3.5 w-3.5" />
                  Attachments
                </label>
                <button
                  onClick={() => setShowAttachForm(!showAttachForm)}
                  className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Attach Link
                </button>
              </div>

              {/* Attach form */}
              {showAttachForm && (
                <form onSubmit={handleAddAttachment} className="bg-slate-50 border border-slate-200 p-4 rounded-xl space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <input
                        type="text"
                        required
                        placeholder="Link Label (e.g. Figma, Doc)"
                        value={attachName}
                        onChange={(e) => setAttachName(e.target.value)}
                        className="w-full border border-slate-200 bg-white rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <input
                        type="url"
                        required
                        placeholder="Paste URL Address"
                        value={attachUrl}
                        onChange={(e) => setAttachUrl(e.target.value)}
                        className="w-full border border-slate-200 bg-white rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2 justify-end">
                    <button
                      type="submit"
                      className="px-3 py-1 bg-blue-600 text-white rounded text-xs font-semibold hover:bg-blue-700"
                    >
                      Add Attachment
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAttachForm(false)}
                      className="px-3 py-1 bg-white border border-slate-200 rounded text-xs text-slate-500 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {/* Attachments List */}
              <div className="grid grid-cols-2 gap-3">
                {card.attachments && card.attachments.map((att: Attachment) => (
                  <div
                    key={att.id}
                    className="border border-slate-200 p-3 rounded-xl flex items-center justify-between gap-3 bg-white hover:border-slate-300 shadow-2xs group"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <Paperclip className="h-4 w-4 text-slate-400 shrink-0" />
                      <div className="min-w-0">
                        <a
                          href={att.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold text-slate-700 hover:text-blue-600 hover:underline truncate block flex items-center gap-1"
                        >
                          {att.name}
                          <ExternalLink className="h-3 w-3 inline" />
                        </a>
                        <span className="text-[10px] text-slate-400">
                          {new Date(att.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={() => handleDeleteAttachment(att.id)}
                      className="text-slate-400 hover:text-red-500 p-1 opacity-0 group-hover:opacity-100 rounded transition-all"
                      title="Remove Link"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {(!card.attachments || card.attachments.length === 0) && (
                  <div className="col-span-2 text-center text-slate-400 italic text-[11px] py-4 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                    No attachments linked yet
                  </div>
                )}
              </div>
            </div>

            {/* Comment Section */}
            <div className="space-y-4 pt-4 border-t border-slate-100">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <MessageSquare className="h-3.5 w-3.5" />
                Comments
              </label>

              {/* Add Comment Form */}
              <form onSubmit={handleAddComment} className="flex gap-3">
                {dbUser?.photoUrl ? (
                  <img
                    src={dbUser.photoUrl}
                    alt=""
                    className="h-8 w-8 rounded-full object-cover shrink-0 ring-1 ring-slate-200"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="h-8 w-8 rounded-full bg-blue-600 text-white font-semibold text-xs flex items-center justify-center shrink-0">
                    {dbUser?.name?.charAt(0).toUpperCase() || "?"}
                  </div>
                )}
                <div className="flex-1 space-y-2">
                  <textarea
                    required
                    placeholder="Write a comment... Use shift+enter for lines"
                    value={commentContent}
                    onChange={(e) => setCommentContent(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleAddComment(e);
                      }
                    }}
                    className="w-full border border-slate-200 rounded-xl p-3 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none h-16 resize-none shadow-3xs"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={!commentContent.trim()}
                      className="px-3.5 py-1.5 text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg shadow-sm disabled:opacity-50 transition-colors"
                    >
                      Comment
                    </button>
                  </div>
                </div>
              </form>

              {/* Comments Timeline */}
              <div className="space-y-4">
                {card.comments && card.comments.map((comm: Comment) => (
                  <div key={comm.id} className="flex gap-3 items-start group">
                    {comm.user.photoUrl ? (
                      <img
                        src={comm.user.photoUrl}
                        alt=""
                        className="h-8 w-8 rounded-full object-cover shrink-0 ring-1 ring-slate-200"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="h-8 w-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 text-xs font-semibold shrink-0">
                        {comm.user.name?.charAt(0).toUpperCase() || comm.user.email.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="flex-1 bg-slate-50 border border-slate-100 p-3.5 rounded-2xl relative min-w-0 shadow-3xs">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-baseline gap-2">
                          <span className="text-xs font-bold text-slate-800">
                            {comm.user.name || comm.user.email.split("@")[0]}
                          </span>
                          <span className="text-[9px] text-slate-400">
                            {new Date(comm.createdAt).toLocaleString([], {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        {comm.user.id === dbUser?.id && (
                          <button
                            onClick={() => handleDeleteComment(comm.id)}
                            className="text-slate-400 hover:text-red-500 p-0.5 rounded opacity-0 group-hover:opacity-100 transition-all"
                            title="Delete comment"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed white-space-pre-wrap min-w-0 break-words">
                        {comm.content}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

          </div>

          {/* Right panel: Meta controls */}
          <div className="w-80 p-6 space-y-6 shrink-0 bg-slate-50/50">
            
            {/* Priority Selector */}
            <div className="space-y-2">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => {
                  setPriority(e.target.value);
                  handleUpdateCard({ priority: e.target.value });
                }}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white font-medium text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer shadow-sm"
              >
                <option value="low">Low Priority</option>
                <option value="medium">Medium Priority</option>
                <option value="high">High Priority</option>
              </select>
            </div>

            {/* Due Date Picker */}
            <div className="space-y-2">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Due Date
              </label>
              <div className="relative">
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => {
                     setDueDate(e.target.value);
                     handleUpdateCard({ dueDate: e.target.value || null });
                  }}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white text-slate-700 font-medium focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer shadow-sm"
                />
              </div>
            </div>

            {/* Label Manager */}
            <div className="space-y-2">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                <span>Labels</span>
                <button
                  onClick={() => setShowTagInput(!showTagInput)}
                  className="text-blue-600 hover:text-blue-800 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </label>

              {/* Tag Input form */}
              {showTagInput && (
                <div className="flex gap-1">
                  <input
                    type="text"
                    required
                    placeholder="Bug, Feature, Docs..."
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleAddTag()}
                    className="flex-1 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                  <button
                    onClick={handleAddTag}
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold text-xs"
                  >
                    Add
                  </button>
                </div>
              )}

              {/* Tag Chips list */}
              <div className="flex flex-wrap gap-1.5">
                {card.labels && card.labels.map((l: string, idx: number) => (
                  <span
                    key={idx}
                    className="text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200/50 px-2.5 py-1 rounded-lg flex items-center gap-1.5"
                  >
                    {l}
                    <button
                      onClick={() => handleRemoveTag(l)}
                      className="text-slate-400 hover:text-slate-600 text-[10px]"
                    >
                      ×
                    </button>
                  </span>
                ))}
                {(!card.labels || card.labels.length === 0) && (
                  <span className="text-[11px] text-slate-400 italic">No labels selected</span>
                )}
              </div>
            </div>

            {/* Assignments Manager */}
            <div className="space-y-2">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Assign Members
              </label>
              <div className="border border-slate-200 bg-white rounded-xl divide-y divide-slate-100 shadow-sm max-h-48 overflow-y-auto">
                {workspaceMembers.map((member) => {
                  const isAssigned = card.assignments?.some((a: any) => a.id === member.id);
                  return (
                    <div
                      key={member.id}
                      onClick={() => handleToggleAssignment(member.id)}
                      className="px-3.5 py-2 flex items-center justify-between gap-2.5 hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {member.photoUrl ? (
                          <img
                            src={member.photoUrl}
                            alt=""
                            className="h-5.5 w-5.5 rounded-full object-cover ring-1 ring-slate-200"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="h-5.5 w-5.5 rounded-full bg-slate-200 text-slate-600 text-[9px] font-bold flex items-center justify-center">
                            {member.name?.charAt(0).toUpperCase() || member.email.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <span className="text-xs font-medium text-slate-700 truncate">
                          {member.name || member.email.split("@")[0]}
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        checked={!!isAssigned}
                        readOnly
                        className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Card History timeline */}
            <div className="space-y-3.5 pt-4 border-t border-slate-100">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <History className="h-3.5 w-3.5" />
                History Timeline
              </label>

              <div className="space-y-3 max-h-40 overflow-y-auto pr-1">
                {card.activities && card.activities.map((act: Activity) => (
                  <div key={act.id} className="flex gap-2 items-start text-[10px] text-slate-500">
                    <Clock className="h-3 w-3 mt-0.5 shrink-0 text-slate-400" />
                    <div>
                      <span className="font-semibold text-slate-700 mr-1">
                        {act.user.name || "Someone"}
                      </span>
                      <span>{act.details}</span>
                      <span className="text-[9px] text-slate-400 block mt-0.5">
                        {new Date(act.createdAt).toLocaleDateString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Delete button */}
            <div className="pt-4 border-t border-slate-100">
              <button
                onClick={handleDeleteCard}
                className="w-full px-3 py-2 border border-red-100 bg-red-50 hover:bg-red-100 hover:border-red-200 text-red-600 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                Delete Task
              </button>
            </div>

          </div>
        </div>

      </div>
    </div>
  );
}
