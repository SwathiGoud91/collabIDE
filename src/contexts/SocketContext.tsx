import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { io, Socket } from "socket.io-client";
import { useAuth } from "./AuthContext.tsx";

interface SocketContextType {
  socket: Socket | null;
  connected: boolean;
  joinBoard: (boardId: number) => void;
  leaveBoard: (boardId: number) => void;
}

const SocketContext = createContext<SocketContextType | undefined>(undefined);

export function SocketProvider({ children }: { children: ReactNode }) {
  const { firebaseUser } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!firebaseUser) {
      if (socket) {
        socket.disconnect();
        setSocket(null);
        setConnected(false);
      }
      return;
    }

    let socketInstance: Socket | null = null;

    const establishConnection = async () => {
      try {
        const token = await firebaseUser.getIdToken();
        
        socketInstance = io({
          auth: { token },
          transports: ["websocket", "polling"],
        });

        socketInstance.on("connect", () => {
          setConnected(true);
          console.log("WebSocket connected successfully");
        });

        socketInstance.on("disconnect", () => {
          setConnected(false);
          console.log("WebSocket disconnected");
        });

        setSocket(socketInstance);
      } catch (err) {
        console.error("Failed to establish socket connection:", err);
      }
    };

    establishConnection();

    return () => {
      if (socketInstance) {
        socketInstance.disconnect();
      }
    };
  }, [firebaseUser]);

  const joinBoard = (boardId: number) => {
    if (socket && connected) {
      socket.emit("join_board", boardId);
    }
  };

  const leaveBoard = (boardId: number) => {
    if (socket && connected) {
      socket.emit("leave_board", boardId);
    }
  };

  return (
    <SocketContext.Provider value={{ socket, connected, joinBoard, leaveBoard }}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const context = useContext(SocketContext);
  if (context === undefined) {
    throw new Error("useSocket must be used within a SocketProvider");
  }
  return context;
}
