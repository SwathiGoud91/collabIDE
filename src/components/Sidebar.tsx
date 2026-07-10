import React, { useState } from "react";
import {
  FolderPlus,
  Plus,
  Compass,
  Users,
  Settings,
  ChevronDown,
  Trash2,
  LogOut,
  UserPlus,
  Kanban,
  X,
  PlusCircle,
} from "lucide-react";
import { Workspace, Board } from "../types.ts";
import { useAuth } from "../contexts/AuthContext.tsx";
import { api } from "../services/api.ts";

interface SidebarProps {
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
  boards: Board[];
  activeBoardId: number | null;
  onSelectWorkspace: (ws: Workspace) => void;
  onSelectBoard: (boardId: number) => void;
  onWorkspaceCreated: () => void;
  onBoardCreated: () => void;
}

export default function Sidebar({
  workspaces,
  activeWorkspace,
  boards,
  activeBoardId,
  onSelectWorkspace,
  onSelectBoard,
  onWorkspaceCreated,
  onBoardCreated,
}: SidebarProps) {
  const { dbUser } = useAuth();
  const [showWsModal, setShowWsModal] = useState(false);
  const [showBoardModal, setShowBoardModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);

  // New Workspace form state
  const [wsName, setWsName] = useState("");
  const [wsDesc, setWsDesc] = useState("");

  // New Board form state
  const [boardName, setBoardName] = useState("");
  const [boardDesc, setBoardDesc] = useState("");
  const [boardColor, setBoardColor] = useState("blue");

  // Invite form state
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("member");
  const [inviteError, setInviteError] = useState("");
  const [inviteSuccess, setInviteSuccess] = useState("");

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsName.trim()) return;

    try {
      const response = await api.post("/workspaces", {
        name: wsName.trim(),
        description: wsDesc.trim() || null,
      });

      if (response.data?.success) {
        setWsName("");
        setWsDesc("");
        setShowWsModal(false);
        onWorkspaceCreated();
      }
    } catch (err) {
      console.error("Error creating workspace:", err);
    }
  };

  const handleCreateBoard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!boardName.trim() || !activeWorkspace) return;

    try {
      const response = await api.post(`/workspaces/${activeWorkspace.id}/boards`, {
        name: boardName.trim(),
        description: boardDesc.trim() || null,
        color: boardColor,
      });

      if (response.data?.success) {
        setBoardName("");
        setBoardDesc("");
        setBoardColor("indigo");
        setShowBoardModal(false);
        onBoardCreated();
      }
    } catch (err) {
      console.error("Error creating board:", err);
    }
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim() || !activeWorkspace) return;

    setInviteError("");
    setInviteSuccess("");

    try {
      const response = await api.post(`/workspaces/${activeWorkspace.id}/invite`, {
        email: inviteEmail.trim(),
        role: inviteRole,
      });

      if (response.data?.success) {
        setInviteSuccess("Member invited successfully!");
        setInviteEmail("");
        onWorkspaceCreated(); // refresh workspace info (including members list)
        setTimeout(() => setShowInviteModal(false), 1500);
      }
    } catch (err: any) {
      console.error("Error inviting member:", err);
      setInviteError(err.response?.data?.message || "Failed to invite member. Ensure the user exists.");
    }
  };

  const handleLeaveWorkspace = async () => {
    if (!activeWorkspace) return;
    if (!window.confirm("Are you sure you want to leave this workspace?")) return;

    try {
      await api.post(`/workspaces/${activeWorkspace.id}/leave`);
      onWorkspaceCreated();
    } catch (err) {
      console.error("Error leaving workspace:", err);
    }
  };

  const colors = [
    { name: "blue", bg: "bg-blue-600" },
    { name: "emerald", bg: "bg-emerald-500" },
    { name: "sky", bg: "bg-sky-500" },
    { name: "rose", bg: "bg-rose-500" },
    { name: "amber", bg: "bg-amber-500" },
    { name: "violet", bg: "bg-violet-500" },
  ];

  return (
    <aside className="w-64 border-r border-slate-200 bg-white flex flex-col shrink-0 select-none">
      {/* Workspaces Section */}
      <div className="p-4 border-b border-slate-100">
        <label className="text-[11px] font-bold text-slate-400 uppercase tracking-widest block mb-2 px-1">
          Workspaces
        </label>
        
        <div className="relative group px-1">
          <select
            value={activeWorkspace?.id || ""}
            onChange={(e) => {
              const ws = workspaces.find((w) => w.id === parseInt(e.target.value));
              if (ws) onSelectWorkspace(ws);
            }}
            className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600 appearance-none cursor-pointer pr-8 shadow-sm"
          >
            {workspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name}
              </option>
            ))}
          </select>
          <ChevronDown className="absolute right-3 top-2.5 h-4 w-4 text-slate-400 pointer-events-none" />
        </div>

        <div className="px-1">
          <button
            onClick={() => setShowWsModal(true)}
            className="w-full mt-2.5 px-3 py-1.5 border border-dashed border-slate-200 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-50 flex items-center justify-center gap-1.5 text-xs font-medium transition-all"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            New Workspace
          </button>
        </div>
      </div>

      {/* Active Workspace Navigation */}
      {activeWorkspace && (
        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          {/* Projects List */}
          <div>
            <div className="flex items-center justify-between mb-2 px-1">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                Projects
              </label>
              <button
                onClick={() => setShowBoardModal(true)}
                className="text-slate-400 hover:text-slate-700 p-0.5 rounded transition-colors"
                title="Create Project"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1 px-1">
              {boards.map((b) => {
                const col = colors.find((c) => c.name === b.color) || colors[0];
                const isActive = activeBoardId === b.id;
                return (
                  <button
                    key={b.id}
                    onClick={() => onSelectBoard(b.id)}
                    className={`w-full px-2.5 py-2 rounded-lg text-left text-xs font-medium flex items-center gap-2.5 transition-all ${
                      isActive
                        ? "bg-blue-50 text-blue-600 border border-blue-100/50"
                        : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                    }`}
                  >
                    <div className={`w-2 h-2 rounded-full ${isActive ? "bg-blue-600" : "bg-slate-300"}`} />
                    <span className="truncate flex-1">{b.name}</span>
                  </button>
                );
              })}
              {boards.length === 0 && (
                <div className="text-[11px] text-slate-400 italic py-2 px-3">
                  No projects created yet
                </div>
              )}
            </div>
          </div>

          {/* Members List */}
          <div>
            <div className="flex items-center justify-between mb-2 px-1">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                Team Members
              </label>
              {(activeWorkspace.role === "owner" || activeWorkspace.role === "admin") && (
                <button
                  onClick={() => setShowInviteModal(true)}
                  className="text-slate-400 hover:text-slate-700 p-0.5 rounded transition-colors"
                  title="Invite Teammate"
                >
                  <UserPlus className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="space-y-2 max-h-48 overflow-y-auto pr-1 px-1">
              {activeWorkspace.members.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {m.photoUrl ? (
                      <img
                        src={m.photoUrl}
                        alt=""
                        className="h-6 w-6 rounded-full object-cover ring-1 ring-slate-200 shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="h-6 w-6 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 text-[10px] font-semibold shrink-0">
                        {m.name?.charAt(0).toUpperCase() || m.email.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-700 truncate leading-none">
                        {m.name || m.email.split("@")[0]}
                      </p>
                      <span className="text-[9px] text-slate-400 font-medium">
                        {m.role}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Sidebar Footer */}
      {activeWorkspace && (
        <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex flex-col gap-2">
          <button
            onClick={handleLeaveWorkspace}
            className="w-full px-3 py-1.5 text-xs text-slate-500 hover:text-red-600 hover:bg-red-50 border border-transparent hover:border-red-100 rounded-lg flex items-center justify-center gap-1.5 transition-all font-medium"
          >
            <LogOut className="h-3.5 w-3.5" />
            Leave Workspace
          </button>
        </div>
      )}

      {/* --- MODALS --- */}

      {/* Create Workspace Modal */}
      {showWsModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-xs flex items-center justify-center z-50">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl p-6 w-96 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-semibold text-slate-900">Create Workspace</h3>
              <button
                onClick={() => setShowWsModal(false)}
                className="text-slate-400 hover:text-slate-600 p-0.5 rounded"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateWorkspace} className="space-y-4">
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  Workspace Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="Acme Corp, Personal, Marketing team..."
                  value={wsName}
                  onChange={(e) => setWsName(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  Description
                </label>
                <textarea
                  placeholder="Briefly describe what this team works on..."
                  value={wsDesc}
                  onChange={(e) => setWsDesc(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-none h-20 resize-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowWsModal(false)}
                  className="px-4 py-2 text-xs text-slate-500 hover:bg-slate-100 rounded-lg transition-colors font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold shadow-sm transition-colors"
                >
                  Create
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Board Modal */}
      {showBoardModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-xs flex items-center justify-center z-50">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl p-6 w-96 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-semibold text-slate-900">Create Board</h3>
              <button
                onClick={() => setShowBoardModal(false)}
                className="text-slate-400 hover:text-slate-600 p-0.5 rounded"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateBoard} className="space-y-4">
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  Board Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="Sprint Planning, Roadmap, Bug Tracker..."
                  value={boardName}
                  onChange={(e) => setBoardName(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  Description
                </label>
                <textarea
                  placeholder="What is this board for?"
                  value={boardDesc}
                  onChange={(e) => setBoardDesc(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-none h-20 resize-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-2">
                  Theme Color
                </label>
                <div className="flex gap-2">
                  {colors.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => setBoardColor(c.name)}
                      className={`h-6 w-6 rounded-full ${c.bg} transition-transform ${
                        boardColor === c.name ? "ring-2 ring-blue-600 scale-110" : "opacity-80 hover:opacity-100"
                      }`}
                    />
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowBoardModal(false)}
                  className="px-4 py-2 text-xs text-slate-500 hover:bg-slate-100 rounded-lg transition-colors font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold shadow-sm transition-colors"
                >
                  Create Board
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Invite Member Modal */}
      {showInviteModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-xs flex items-center justify-center z-50">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl p-6 w-96 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-semibold text-slate-900">Invite Teammate</h3>
              <button
                onClick={() => {
                  setShowInviteModal(false);
                  setInviteError("");
                  setInviteSuccess("");
                }}
                className="text-slate-400 hover:text-slate-600 p-0.5 rounded"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleInviteMember} className="space-y-4">
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  placeholder="collaborator@example.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  Workspace Role
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-none bg-white"
                >
                  <option value="member">Member (Can create & edit)</option>
                  <option value="admin">Admin (Full administrative controls)</option>
                </select>
              </div>

              {inviteError && (
                <p className="text-[11px] text-red-500 font-medium bg-red-50 border border-red-100 p-2.5 rounded-lg">
                  {inviteError}
                </p>
              )}

              {inviteSuccess && (
                <p className="text-[11px] text-emerald-600 font-medium bg-emerald-50 border border-emerald-100 p-2.5 rounded-lg">
                  {inviteSuccess}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowInviteModal(false);
                    setInviteError("");
                    setInviteSuccess("");
                  }}
                  className="px-4 py-2 text-xs text-slate-500 hover:bg-slate-100 rounded-lg transition-colors font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold shadow-sm transition-colors"
                >
                  Invite Member
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </aside>
  );
}
