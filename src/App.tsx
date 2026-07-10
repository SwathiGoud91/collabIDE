import { useState, useEffect } from "react";
import { useAuth } from "./contexts/AuthContext.tsx";
import { useSocket } from "./contexts/SocketContext.tsx";
import { api } from "./services/api.ts";
import { Workspace, Board, List, Card, Activity } from "./types.ts";
import Header from "./components/Header.tsx";
import Sidebar from "./components/Sidebar.tsx";
import BoardCanvas from "./components/BoardCanvas.tsx";
import IDEWorkspace from "./components/IDEWorkspace.tsx";
import CardModal from "./components/CardModal.tsx";
import ActivityLog from "./components/ActivityLog.tsx";
import AccountSettings from "./components/AccountSettings.tsx";
import {
  Search,
  Filter,
  Users,
  Compass,
  Plus,
  Kanban,
  Zap,
  Lock,
  Globe,
  Loader2,
} from "lucide-react";

export default function App() {
  const { dbUser, loading: authLoading, signInWithGoogle, dbOffline } = useAuth();
  const { joinBoard, leaveBoard, socket, connected } = useSocket();

  // Selected State
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspace, setActiveWorkspace] = useState<Workspace | null>(null);
  const [boards, setBoards] = useState<Board[]>([]);
  const [activeBoardId, setActiveBoardId] = useState<number | null>(null);
  const [lists, setLists] = useState<List[]>([]);
  const [boardActivities, setBoardActivities] = useState<Activity[]>([]);

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPriority, setSelectedPriority] = useState("all");
  const [selectedAssignee, setSelectedAssignee] = useState<number | null>(null);
  const [selectedLabel, setSelectedLabel] = useState("all");

  // Open Overlays State
  const [selectedCardId, setSelectedCardId] = useState<number | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showActivityLog, setShowActivityLog] = useState(false);

  // General lists of labels across active board for filter dropdown
  const [allBoardLabels, setAllBoardLabels] = useState<string[]>([]);

  // Local helper loaders
  const [dataLoading, setDataLoading] = useState(false);
  const [viewMode, setViewMode] = useState<"editor" | "board">("editor");

  // Fetch Workspaces
  const fetchWorkspaces = async () => {
    try {
      const response = await api.get("/workspaces");
      if (response.data?.success) {
        const wsList = response.data.data;
        setWorkspaces(wsList);
        
        // Default to first workspace if none selected or old one no longer exists
        if (wsList.length > 0) {
          const current = activeWorkspace
            ? wsList.find((w: any) => w.id === activeWorkspace.id) || wsList[0]
            : wsList[0];
          setActiveWorkspace(current);
        } else {
          setActiveWorkspace(null);
        }
      }
    } catch (err) {
      console.error("Error fetching workspaces:", err);
    }
  };

  // Fetch Boards inside active workspace
  const fetchBoards = async (workspaceId: number) => {
    try {
      const response = await api.get(`/workspaces/${workspaceId}/boards`);
      if (response.data?.success) {
        const boardList = response.data.data;
        setBoards(boardList);

        // Default to first board
        if (boardList.length > 0) {
          const defaultBoardId = activeBoardId && boardList.some((b: any) => b.id === activeBoardId)
            ? activeBoardId
            : boardList[0].id;
          setActiveBoardId(defaultBoardId);
        } else {
          setActiveBoardId(null);
          setLists([]);
          setBoardActivities([]);
        }
      }
    } catch (err) {
      console.error("Error fetching boards:", err);
    }
  };

  // Fetch Lists & Cards inside active board
  const fetchBoardContent = async (boardId: number) => {
    setDataLoading(true);
    try {
      const response = await api.get(`/boards/${boardId}/lists`);
      if (response.data?.success) {
        const listsData = response.data.data;
        setLists(listsData);

        // Compute unique list of labels for filtering
        const labelsSet = new Set<string>();
        listsData.forEach((list: List) => {
          list.cards.forEach((card: Card) => {
            if (card.labels) {
              card.labels.forEach((label) => labelsSet.add(label));
            }
          });
        });
        setAllBoardLabels(Array.from(labelsSet));
      }

      // Fetch Board activities too
      const actResponse = await api.get(`/boards/${boardId}/activities`);
      if (actResponse.data?.success) {
        setBoardActivities(actResponse.data.data);
      }
    } catch (err) {
      console.error("Error fetching board content:", err);
    } finally {
      setDataLoading(false);
    }
  };

  // Load workspaces on login
  useEffect(() => {
    if (dbUser) {
      fetchWorkspaces();
    }
  }, [dbUser]);

  // Load boards when active workspace changes
  useEffect(() => {
    if (activeWorkspace) {
      fetchBoards(activeWorkspace.id);
    }
  }, [activeWorkspace]);

  // Handle active board changes and WebSocket room subscriptions
  useEffect(() => {
    if (activeBoardId) {
      fetchBoardContent(activeBoardId);
      joinBoard(activeBoardId);

      return () => {
        leaveBoard(activeBoardId);
      };
    }
  }, [activeBoardId]);

  // WebSocket Global listeners for Board updates
  useEffect(() => {
    if (socket && activeBoardId) {
      const handleBoardChanged = () => {
        fetchBoardContent(activeBoardId);
      };

      const handleActivityLogged = (act: Activity) => {
        setBoardActivities((prev) => [act, ...prev]);
      };

      // Register live events to refresh UI authoritatively
      socket.on("board_content_changed", handleBoardChanged);
      socket.on("activity_logged", handleActivityLogged);

      return () => {
        socket.off("board_content_changed", handleBoardChanged);
        socket.off("activity_logged", handleActivityLogged);
      };
    }
  }, [socket, activeBoardId]);

  // Sign In Trigger
  const handleLogin = async () => {
    try {
      await signInWithGoogle();
    } catch (err: any) {
      console.error("Login failed:", err);
      if (err?.code === "auth/unauthorized-domain") {
        alert(`Sign in failed:\n\nThe domain "${window.location.hostname}" is not authorized in your Firebase Project.\n\nTo fix this, go to your Firebase Console -> Authentication -> Settings -> Authorized Domains, and add "${window.location.hostname}" to the list!`);
      } else {
        alert(`Sign in failed: ${err?.message || "Ensure popups are enabled and try again."}`);
      }
    }
  };

  // Loading Screen
  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-4">
        <Loader2 className="animate-spin h-8 w-8 text-blue-600" />
        <span className="text-xs font-semibold text-slate-400 tracking-wide">Syncing authenticated session...</span>
      </div>
    );
  }

  // Database Offline Assistant Screen
  if (dbOffline) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-6 py-12 select-none relative overflow-hidden">
        {/* Subtle decorative circles */}
        <div className="absolute top-1/4 left-1/4 h-96 w-96 rounded-full bg-red-50/70 blur-3xl -z-10 pointer-events-none" />
        <div className="absolute bottom-1/4 right-1/4 h-96 w-96 rounded-full bg-slate-100/50 blur-3xl -z-10 pointer-events-none" />

        <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl shadow-xl p-8 space-y-6 relative">
          <div className="space-y-2 text-center">
            <div className="h-12 w-12 rounded-xl bg-red-50 text-red-600 flex items-center justify-center font-extrabold text-lg mx-auto">
              ⚠️
            </div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Database Connection Required
            </h1>
            <p className="text-xs text-slate-500 leading-relaxed max-w-md mx-auto">
              CollabIDE is a full-stack real-time workspace. Since it is currently deployed to Render, you need to connect an external PostgreSQL database.
            </p>
          </div>

          <div className="border-t border-slate-100 pt-6 space-y-4">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">How to connect your database (Free & Easy):</h3>
            
            <div className="space-y-4">
              <div className="flex gap-3.5 items-start">
                <span className="h-5 w-5 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">1</span>
                <div>
                  <h4 className="text-xs font-bold text-slate-800">Create a Free PostgreSQL Database</h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Go to your <strong className="text-slate-700">Render Dashboard</strong>, click <strong className="text-slate-700">New +</strong> and select <strong className="text-slate-700">PostgreSQL</strong>. Name it <code className="bg-slate-100 px-1 py-0.5 rounded text-red-600 font-mono text-[10px]">collabide-db</code> and click Create.
                  </p>
                </div>
              </div>

              <div className="flex gap-3.5 items-start">
                <span className="h-5 w-5 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">2</span>
                <div>
                  <h4 className="text-xs font-bold text-slate-800">Copy the External Database URL</h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Once created, scroll down to the "Connections" section of your database page on Render and copy the <strong className="text-slate-700">External Database URL</strong>.
                  </p>
                </div>
              </div>

              <div className="flex gap-3.5 items-start">
                <span className="h-5 w-5 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">3</span>
                <div>
                  <h4 className="text-xs font-bold text-slate-800">Configure Render Environment Settings</h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Go to your <strong className="text-slate-700">Render Web Service</strong> settings, click the <strong className="text-slate-700">Environment</strong> tab, add a new environment variable named <code className="bg-slate-100 px-1.5 py-0.5 rounded text-blue-600 font-mono text-[10px]">DATABASE_URL</code>, and paste your external database URL.
                  </p>
                </div>
              </div>

              <div className="flex gap-3.5 items-start">
                <span className="h-5 w-5 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">4</span>
                <div>
                  <h4 className="text-xs font-bold text-slate-800">Save and Deploy</h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Click <strong className="text-slate-700">Save Changes</strong> on Render. Render will automatically redeploy your Web Service, and CollabIDE will connect successfully!
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-5 flex justify-end gap-3">
            <button 
              onClick={() => window.open("https://dashboard.render.com", "_blank")}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg transition-colors cursor-pointer"
            >
              Open Render Dashboard
            </button>
            <button 
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer"
            >
              Check Connection Again
            </button>
          </div>
        </div>
      </div>
    );
  }

  // LOGIN LANDING PAGE
  if (!dbUser) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-between items-center px-6 py-12 select-none relative overflow-hidden">
        {/* Subtle decorative circles */}
        <div className="absolute top-1/4 left-1/4 h-96 w-96 rounded-full bg-blue-50/70 blur-3xl -z-10 pointer-events-none" />
        <div className="absolute bottom-1/4 right-1/4 h-96 w-96 rounded-full bg-slate-100/50 blur-3xl -z-10 pointer-events-none" />

        <div className="w-full max-w-sm shrink-0" />

        {/* Center Card */}
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xl p-8 space-y-8 flex flex-col items-center relative">
          <div className="space-y-3.5 text-center">
            <div className="h-12 w-12 rounded-xl bg-gradient-to-tr from-blue-600 to-purple-600 flex items-center justify-center text-white font-extrabold text-lg shadow-md mx-auto">
              cI
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center justify-center gap-1">
              <span className="bg-gradient-to-r from-blue-600 to-purple-600 text-transparent bg-clip-text font-extrabold">collab</span>
              <span className="text-slate-800 font-bold bg-slate-100 px-2 py-0.5 rounded-lg text-sm border border-slate-200">IDE</span>
            </h1>
            <p className="text-xs text-slate-500 leading-relaxed max-w-xs mx-auto">
              A real-time, collaborative development environment and planning workspace built for developer velocity.
            </p>
          </div>

          {/* Scannable Features List */}
          <div className="w-full space-y-4 border-t border-b border-slate-100 py-6">
            <div className="flex gap-3 items-start">
              <Zap className="h-4 w-4 text-blue-600 mt-0.5 shrink-0" />
              <div>
                <h4 className="text-xs font-semibold text-slate-800">Instant Real-Time updates</h4>
                <p className="text-[11px] text-slate-400">See updates instantly as colleagues move cards or comment.</p>
              </div>
            </div>
            <div className="flex gap-3 items-start">
              <Users className="h-4 w-4 text-blue-600 mt-0.5 shrink-0" />
              <div>
                <h4 className="text-xs font-semibold text-slate-800">Workspace Collaboration</h4>
                <p className="text-[11px] text-slate-400">Invite colleagues, assign owners, and model projects together.</p>
              </div>
            </div>
            <div className="flex gap-3 items-start">
              <Compass className="h-4 w-4 text-blue-600 mt-0.5 shrink-0" />
              <div>
                <h4 className="text-xs font-semibold text-slate-800">Rich Activities Timeline</h4>
                <p className="text-[11px] text-slate-400">Maintain full audit trails on lists reordering, comments, and tags.</p>
              </div>
            </div>
          </div>

          <button
            onClick={handleLogin}
            className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold text-xs flex items-center justify-center gap-3 shadow-md hover:shadow-lg transition-all cursor-pointer"
          >
            <svg className="h-4 w-4 text-white fill-current" viewBox="0 0 24 24">
              <path d="M12.24 10.285V13.4h6.887c-.275 1.565-1.88 4.604-6.887 4.604-4.33 0-7.859-3.578-7.859-8s3.53-8 7.859-8c2.46 0 4.105 1.025 5.047 1.926l2.427-2.334C17.955 2.192 15.34 1 12.24 1 6.033 1 1 6.033 1 12.24s5.033 11.24 11.24 11.24c6.478 0 10.793-4.537 10.793-10.984 0-.743-.08-1.303-.177-1.711H12.24z" />
            </svg>
            Sign in with Google
          </button>
        </div>

        {/* Footer */}
        <div className="text-[11px] text-slate-400 font-medium">
          Secure, Cloud SQL backended relational collaborative service.
        </div>
      </div>
    );
  }

  // ACTIVE MAIN WORKSPACE
  const activeBoard = boards.find((b) => b.id === activeBoardId);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col overflow-hidden select-none">
      {/* Header bar */}
      <Header
        activeWorkspaceName={activeWorkspace?.name}
        onOpenSettings={() => setShowSettings(true)}
      />

      <div className="flex-1 flex overflow-hidden">
        {/* Left Sidebar */}
        <Sidebar
          workspaces={workspaces}
          activeWorkspace={activeWorkspace}
          boards={boards}
          activeBoardId={activeBoardId}
          onSelectWorkspace={(ws) => {
            setActiveWorkspace(ws);
            setBoards([]);
            setActiveBoardId(null);
          }}
          onSelectBoard={(id) => setActiveBoardId(id)}
          onWorkspaceCreated={fetchWorkspaces}
          onBoardCreated={() => activeWorkspace && fetchBoards(activeWorkspace.id)}
        />

        {/* Board Main Area */}
        <main className="flex-1 flex flex-col overflow-hidden bg-slate-50">
          {activeBoard ? (
            <>
              {/* Board Sub-header bar containing Filters & Controls */}
              <div className="h-16 border-b border-slate-200 bg-white px-8 flex items-center justify-between shrink-0 select-none">
                
                {/* Left controls: Board Title and metadata */}
                <div className="flex items-center gap-6">
                  <div>
                    <h1 className="text-xs font-bold text-slate-900 tracking-tight uppercase tracking-widest">
                      {activeBoard.name}
                    </h1>
                    {activeBoard.description && (
                      <p className="text-[10px] text-slate-400 font-medium truncate max-w-xs">
                        {activeBoard.description}
                      </p>
                    )}
                  </div>

                  {/* View Mode Switcher */}
                  <div className="bg-slate-100 p-0.5 rounded-lg flex items-center">
                    <button
                      onClick={() => setViewMode("editor")}
                      className={`px-3 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                        viewMode === "editor"
                          ? "bg-white text-blue-600 shadow-xs"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      Collaborative Editor
                    </button>
                    <button
                      onClick={() => setViewMode("board")}
                      className={`px-3 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                        viewMode === "board"
                          ? "bg-white text-blue-600 shadow-xs"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      Planning Board
                    </button>
                  </div>
                </div>

                {/* Right controls: Dynamic Filter forms & Search */}
                <div className="flex items-center gap-3">
                  {/* Search box */}
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="Filter cards..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="border border-slate-200 pl-8 pr-3 py-1.5 rounded-lg text-xs w-48 focus:outline-none focus:ring-1 focus:ring-blue-600 bg-slate-50/50 text-slate-800"
                    />
                    <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  </div>

                  {/* Priority Filter */}
                  <select
                    value={selectedPriority}
                    onChange={(e) => setSelectedPriority(e.target.value)}
                    className="border border-slate-200 px-2.5 py-1.5 rounded-lg text-xs bg-white text-slate-600 focus:outline-none focus:ring-1 focus:ring-blue-600 cursor-pointer"
                  >
                    <option value="all">All Priorities</option>
                    <option value="low">Low Priority</option>
                    <option value="medium">Medium Priority</option>
                    <option value="high">High Priority</option>
                  </select>

                  {/* Labels Filter */}
                  <select
                    value={selectedLabel}
                    onChange={(e) => setSelectedLabel(e.target.value)}
                    className="border border-slate-200 px-2.5 py-1.5 rounded-lg text-xs bg-white text-slate-600 focus:outline-none focus:ring-1 focus:ring-blue-600 cursor-pointer"
                  >
                    <option value="all">All Labels</option>
                    {allBoardLabels.map((l) => (
                      <option key={l} value={l}>
                        Label: {l}
                      </option>
                    ))}
                  </select>

                  {/* Assignees Filter */}
                  <select
                    value={selectedAssignee === null ? "" : selectedAssignee}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedAssignee(val === "" ? null : parseInt(val));
                    }}
                    className="border border-slate-200 px-2.5 py-1.5 rounded-lg text-xs bg-white text-slate-600 focus:outline-none focus:ring-1 focus:ring-blue-600 cursor-pointer"
                  >
                    <option value="">All Assignees</option>
                    {activeWorkspace?.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name || m.email.split("@")[0]}
                      </option>
                    ))}
                  </select>

                  {/* Activity Drawer Toggle Button */}
                  <button
                    onClick={() => setShowActivityLog(!showActivityLog)}
                    className={`p-2 rounded-lg border transition-colors flex items-center gap-1.5 text-xs font-semibold ${
                      showActivityLog
                        ? "bg-blue-50 text-blue-600 border-blue-200"
                        : "bg-white text-slate-500 border-slate-200 hover:text-slate-800 hover:bg-slate-50"
                    }`}
                  >
                    <Compass className="h-4 w-4" />
                    <span>Activity</span>
                  </button>
                </div>
              </div>

              {/* Main Canvas Columns */}
              <div className="flex-1 flex overflow-hidden relative">
                {viewMode === "editor" ? (
                  <IDEWorkspace
                    boardId={activeBoard.id}
                    onRefreshProject={() => fetchBoardContent(activeBoard.id)}
                  />
                ) : dataLoading && lists.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center">
                    <Loader2 className="animate-spin h-6 w-6 text-blue-600" />
                  </div>
                ) : (
                  <BoardCanvas
                    boardId={activeBoard.id}
                    lists={lists}
                    searchQuery={searchQuery}
                    selectedPriority={selectedPriority}
                    selectedAssignee={selectedAssignee}
                    selectedLabel={selectedLabel}
                    onCardClick={(c) => setSelectedCardId(c.id)}
                    onRefresh={() => fetchBoardContent(activeBoard.id)}
                  />
                )}

                {/* Collapsible board activity drawer */}
                <ActivityLog
                  isOpen={showActivityLog}
                  onClose={() => setShowActivityLog(false)}
                  activities={boardActivities}
                />
              </div>

              {/* Bottom Tool Bar / Footer */}
              <footer className="h-12 border-t border-slate-200 bg-white flex items-center justify-between px-8 text-[11px] text-slate-400 shrink-0">
                <div className="flex gap-6">
                  <span className="hover:text-slate-600 cursor-pointer">⌘ K Search</span>
                  <span className="hover:text-slate-600 cursor-pointer">Shift + ? Shortcuts</span>
                </div>
                <div className="flex gap-4">
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-green-500"></span> API Status: Optimal
                  </span>
                  <span>v1.2.4-stable</span>
                </div>
              </footer>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 bg-slate-50 select-none">
              <Kanban className="h-10 w-10 text-slate-300 mb-3" />
              <h2 className="text-sm font-semibold text-slate-800">No active board selected</h2>
              <p className="text-xs text-slate-400 mt-1.5 max-w-xs">
                Select an existing board from the left sidebar or create a new board to start modeling tasks collaboratively!
              </p>
            </div>
          )}
        </main>
      </div>

      {/* --- OVERLAYS --- */}

      {/* Card Details Modal */}
      {selectedCardId && activeWorkspace && (
        <CardModal
          cardId={selectedCardId}
          workspaceMembers={activeWorkspace.members}
          onClose={() => setSelectedCardId(null)}
          onRefreshBoard={() => activeBoardId && fetchBoardContent(activeBoardId)}
        />
      )}

      {/* Account Profile Settings Modal */}
      {showSettings && (
        <AccountSettings onClose={() => setShowSettings(false)} />
      )}
    </div>
  );
}
