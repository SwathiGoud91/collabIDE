import { X, Clock, Compass } from "lucide-react";
import { Activity } from "../types.ts";

interface ActivityLogProps {
  isOpen: boolean;
  onClose: () => void;
  activities: Activity[];
}

export default function ActivityLog({ isOpen, onClose, activities }: ActivityLogProps) {
  if (!isOpen) return null;

  return (
    <div className="w-80 border-l border-slate-200 bg-white h-full flex flex-col shrink-0 select-none animate-in slide-in-from-right duration-200">
      {/* Header */}
      <div className="p-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/50">
        <h3 className="text-xs font-bold text-slate-700 tracking-tight flex items-center gap-1.5 uppercase">
          <Compass className="h-4 w-4 text-blue-600" />
          Board Activity Log
        </h3>
        <button
          onClick={onClose}
          className="text-slate-400 hover:text-slate-600 p-1 hover:bg-slate-100 rounded-lg transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Body Timeline */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {activities.map((act) => (
          <div key={act.id} className="flex gap-2.5 items-start">
            {act.user?.photoUrl ? (
              <img
                src={act.user.photoUrl}
                alt=""
                className="h-6 w-6 rounded-full object-cover shrink-0 ring-1 ring-slate-200"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="h-6 w-6 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 text-[10px] font-bold shrink-0">
                {act.user?.name?.charAt(0).toUpperCase() || "?"}
              </div>
            )}
            <div className="flex-1 space-y-1">
              <p className="text-xs text-slate-600 leading-normal">
                <span className="font-semibold text-slate-800">
                  {act.user?.name || "A collaborator"}
                </span>{" "}
                {act.details}
              </p>
              <span className="text-[10px] text-slate-400 font-medium flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {new Date(act.createdAt).toLocaleString([], {
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </div>
          </div>
        ))}

        {activities.length === 0 && (
          <div className="text-center text-slate-400 italic text-xs py-12">
            No board activities recorded yet
          </div>
        )}
      </div>
    </div>
  );
}
