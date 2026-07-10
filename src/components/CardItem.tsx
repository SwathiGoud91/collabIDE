import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Card } from "../types.ts";
import { Calendar, AlignLeft, Paperclip, MessageSquare } from "lucide-react";

interface CardItemProps {
  key?: any;
  card: Card;
  onClick: (card: Card) => void;
}

export default function CardItem({ card, onClick }: CardItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: card.id,
    data: {
      type: "Card",
      card,
    },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  const priorityColors = {
    low: "bg-blue-50 text-blue-700 border-blue-100",
    medium: "bg-amber-50 text-amber-700 border-amber-100",
    high: "bg-red-50 text-red-700 border-red-100",
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={() => onClick(card)}
      className="bg-white border border-slate-200 p-4 rounded-lg shadow-sm hover:shadow-md hover:border-slate-300 transition-all cursor-pointer group space-y-3 relative active:cursor-grabbing"
    >
      {/* Header: Priority & Labels */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={`text-[9px] font-bold px-2 py-0.5 rounded border ${
            priorityColors[card.priority]
          } uppercase tracking-wider`}
        >
          {card.priority}
        </span>
        {card.labels && card.labels.map((l, idx) => (
          <span
            key={idx}
            className="text-[9px] font-semibold bg-slate-100 text-slate-600 border border-slate-200/60 px-1.5 py-0.5 rounded"
          >
            {l}
          </span>
        ))}
      </div>

      {/* Body: Title & Description Indicator */}
      <div className="space-y-1">
        <h4 className="text-sm font-semibold text-slate-800 leading-snug group-hover:text-blue-600 transition-colors">
          {card.title}
        </h4>
        {card.description && (
          <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
            {card.description}
          </p>
        )}
      </div>

      {/* Footer: Metadata & Assignments */}
      <div className="flex items-center justify-between border-t border-slate-100 pt-2.5">
        <div className="flex items-center gap-3.5 text-slate-400 text-[10px]">
          {card.dueDate && (
            <div className="flex items-center gap-1 text-slate-500 font-medium bg-slate-50 px-1.5 py-0.5 rounded border border-slate-100">
              <Calendar className="h-3 w-3" />
              <span>
                {new Date(card.dueDate).toLocaleDateString([], {
                  month: "short",
                  day: "numeric",
                })}
              </span>
            </div>
          )}

          {card.attachmentsCount > 0 && (
            <div className="flex items-center gap-0.5">
              <Paperclip className="h-3.5 w-3.5" />
              <span>{card.attachmentsCount}</span>
            </div>
          )}
        </div>

        {/* Assigned Avatars */}
        <div className="flex -space-x-1.5 overflow-hidden">
          {card.assignments && card.assignments.map((u) => (
            u.photoUrl ? (
              <img
                key={u.id}
                src={u.photoUrl}
                alt=""
                className="h-5 w-5 rounded-full object-cover ring-2 ring-white"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div
                key={u.id}
                className="h-5 w-5 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-[8px] font-bold flex items-center justify-center ring-2 ring-white"
              >
                {u.name?.charAt(0).toUpperCase() || u.email.charAt(0).toUpperCase()}
              </div>
            )
          ))}
        </div>
      </div>
    </div>
  );
}
