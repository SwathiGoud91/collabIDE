import React, { useState } from "react";
import {
  DndContext,
  useSensors,
  useSensor,
  PointerSensor,
  DragEndEvent,
  DragOverEvent,
  useDroppable,
} from "@dnd-kit/core";
import {
  SortableContext,
  rectSortingStrategy,
} from "@dnd-kit/sortable";
import { List, Card } from "../types.ts";
import { Plus, Trash2, X, Check, Eye } from "lucide-react";
import CardItem from "./CardItem.tsx";
import { api } from "../services/api.ts";

interface BoardCanvasProps {
  boardId: number;
  lists: List[];
  searchQuery: string;
  selectedPriority: string;
  selectedAssignee: number | null;
  selectedLabel: string;
  onCardClick: (card: Card) => void;
  onRefresh: () => void;
}

export default function BoardCanvas({
  boardId,
  lists,
  searchQuery,
  selectedPriority,
  selectedAssignee,
  selectedLabel,
  onCardClick,
  onRefresh,
}: BoardCanvasProps) {
  const [newListFormOpen, setNewListFormOpen] = useState(false);
  const [newListName, setNewListName] = useState("");

  // Track adding a card state per listId
  const [activeCardListId, setActiveCardListId] = useState<number | null>(null);
  const [newCardTitle, setNewCardTitle] = useState("");

  // Set up sensors for DND kit
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // Avoid accidental drags on simple click
      },
    })
  );

  // Filter lists & cards based on active searches and filters
  const getFilteredCards = (cardsList: Card[]) => {
    return cardsList.filter((card) => {
      // 1. Search Query filter
      const matchesSearch =
        !searchQuery ||
        card.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (card.description && card.description.toLowerCase().includes(searchQuery.toLowerCase()));

      // 2. Priority filter
      const matchesPriority =
        selectedPriority === "all" || card.priority === selectedPriority;

      // 3. Assignee filter
      const matchesAssignee =
        selectedAssignee === null ||
        (card.assignments && card.assignments.some((u) => u.id === selectedAssignee));

      // 4. Label filter
      const matchesLabel =
        selectedLabel === "all" ||
        (card.labels && card.labels.includes(selectedLabel));

      return matchesSearch && matchesPriority && matchesAssignee && matchesLabel;
    });
  };

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;

    try {
      const response = await api.post(`/boards/${boardId}/lists`, {
        name: newListName.trim(),
      });
      if (response.data?.success) {
        setNewListName("");
        setNewListFormOpen(false);
        onRefresh();
      }
    } catch (err) {
      console.error("Error creating list:", err);
    }
  };

  const handleCreateCard = async (listId: number) => {
    if (!newCardTitle.trim()) return;

    try {
      const response = await api.post("/cards", {
        listId,
        title: newCardTitle.trim(),
      });
      if (response.data?.success) {
        setNewCardTitle("");
        setActiveCardListId(null);
        onRefresh();
      }
    } catch (err) {
      console.error("Error creating card:", err);
    }
  };

  const handleDeleteList = async (listId: number) => {
    if (!window.confirm("Are you sure you want to delete this list and all its cards?")) return;

    try {
      const response = await api.delete(`/lists/${listId}`);
      if (response.data?.success) {
        onRefresh();
      }
    } catch (err) {
      console.error("Error deleting list:", err);
    }
  };

  // Drag handles for card reordering
  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;

    const activeId = active.id as number;
    const overId = over.id as number;

    // Find dragged card
    let draggedCard: Card | null = null;
    let originList: List | null = null;
    let targetList: List | null = null;

    for (const list of lists) {
      const found = list.cards.find((c) => c.id === activeId);
      if (found) {
        draggedCard = found;
        originList = list;
        break;
      }
    }

    if (!draggedCard || !originList) return;

    // Check if dragged directly over a list column or over another card
    let targetListId: number | null = null;
    
    // Check if over container is a column
    const overList = lists.find((l) => l.id === overId);
    if (overList) {
      targetListId = overList.id;
      targetList = overList;
    } else {
      // Dropped over another card, find its list
      for (const list of lists) {
        if (list.cards.some((c) => c.id === overId)) {
          targetListId = list.id;
          targetList = list;
          break;
        }
      }
    }

    if (!targetListId || !targetList) return;

    // Compute updated positions inside the target list
    const targetCards = [...targetList.cards];
    
    // If dragging to a different list, remove from old list
    if (originList.id !== targetListId) {
      const activeIdx = originList.cards.findIndex((c) => c.id === activeId);
      originList.cards.splice(activeIdx, 1);
      draggedCard.listId = targetListId;
    }

    // Find correct drop index in target list
    const overIdx = targetCards.findIndex((c) => c.id === overId);
    const activeIdxInTarget = targetCards.findIndex((c) => c.id === activeId);
    
    if (activeIdxInTarget !== -1) {
      targetCards.splice(activeIdxInTarget, 1);
    }

    let insertIdx = overIdx === -1 ? targetCards.length : overIdx;
    targetCards.splice(insertIdx, 0, draggedCard);

    // Compute new positions (multiples of 1000)
    const updatedOrders = targetCards.map((c, idx) => ({
      id: c.id,
      listId: targetListId!,
      position: (idx + 1) * 1000,
    }));

    // Local state updates immediately (optimistic update)
    targetList.cards = targetCards;

    try {
      await api.post(`/boards/${boardId}/cards/reorder`, {
        orders: updatedOrders,
      });
      // Refresh to ensure server-synced values match up
      onRefresh();
    } catch (err) {
      console.error("Error reordering cards:", err);
      onRefresh(); // revert optimistic state on error
    }
  };

  return (
    <div className="flex-1 overflow-x-auto bg-slate-50 p-8 flex gap-6 select-none items-start">
      <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
        {lists.map((list) => {
          const filteredCards = getFilteredCards(list.cards);
          return (
            <ListColumn
              key={list.id}
              list={list}
              filteredCards={filteredCards}
              activeCardListId={activeCardListId}
              newCardTitle={newCardTitle}
              onCardClick={onCardClick}
              onDeleteList={handleDeleteList}
              onAddCardClick={(id) => {
                setActiveCardListId(id);
                setNewCardTitle("");
              }}
              onCancelAddCard={() => setActiveCardListId(null)}
              onNewCardTitleChange={(val) => setNewCardTitle(val)}
              onSubmitCard={() => handleCreateCard(list.id)}
            />
          );
        })}
      </DndContext>

      {/* Add New List Form Column */}
      <div className="w-72 bg-white border border-dashed border-slate-200 rounded-xl p-4 shrink-0 hover:bg-slate-50/50 transition-colors duration-200 shadow-sm">
        {!newListFormOpen ? (
          <button
            onClick={() => setNewListFormOpen(true)}
            className="w-full text-slate-500 hover:text-slate-800 flex items-center justify-center gap-1.5 text-xs font-semibold py-1 px-2.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Add another list
          </button>
        ) : (
          <form onSubmit={handleCreateList} className="space-y-3">
            <input
              type="text"
              required
              autoFocus
              placeholder="Enter list title..."
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-none"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg shadow-sm"
              >
                Add List
              </button>
              <button
                type="button"
                onClick={() => setNewListFormOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg border border-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

/* Sub-component for individual column */
interface ColumnProps {
  key?: any;
  list: List;
  filteredCards: Card[];
  activeCardListId: number | null;
  newCardTitle: string;
  onCardClick: (card: Card) => void;
  onDeleteList: (id: number) => void;
  onAddCardClick: (id: number) => void;
  onCancelAddCard: () => void;
  onNewCardTitleChange: (val: string) => void;
  onSubmitCard: () => void;
}

function ListColumn({
  list,
  filteredCards,
  activeCardListId,
  newCardTitle,
  onCardClick,
  onDeleteList,
  onAddCardClick,
  onCancelAddCard,
  onNewCardTitleChange,
  onSubmitCard,
}: ColumnProps) {
  const { setNodeRef } = useDroppable({
    id: list.id,
  });

  return (
    <div
      ref={setNodeRef}
      className="w-72 bg-slate-100/50 border border-slate-200/50 rounded-2xl flex flex-col max-h-[82vh] shrink-0 shadow-sm"
    >
      {/* Column Header */}
      <div className="p-4 flex items-center justify-between shrink-0">
        <h3 className="text-xs font-bold uppercase tracking-widest text-slate-500 flex items-center gap-2 truncate flex-1">
          {list.name}
          <span className="bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded text-[10px]">
            {filteredCards.length}
          </span>
        </h3>
        <button
          onClick={() => onDeleteList(list.id)}
          className="text-slate-400 hover:text-red-500 p-1 rounded-md transition-colors"
          title="Delete List"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Column Cards Container */}
      <div className="flex-1 overflow-y-auto px-3 pb-2 space-y-3">
        <SortableContext items={filteredCards.map((c) => c.id)} strategy={rectSortingStrategy}>
          {filteredCards.map((card) => (
            <CardItem key={card.id} card={card} onClick={onCardClick} />
          ))}
        </SortableContext>

        {filteredCards.length === 0 && (
          <div className="text-[10px] text-slate-400 italic text-center py-6 border border-dashed border-slate-200 rounded-xl bg-white/40">
            No cards
          </div>
        )}
      </div>

      {/* Column Footer: Card Creator */}
      <div className="p-3 bg-slate-50/80 border-t border-slate-200/60 rounded-b-2xl shrink-0">
        {activeCardListId !== list.id ? (
          <button
            onClick={() => onAddCardClick(list.id)}
            className="w-full text-slate-500 hover:text-slate-800 flex items-center justify-center gap-1.5 text-xs font-semibold py-1.5 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add a card
          </button>
        ) : (
          <div className="space-y-2">
            <textarea
              required
              autoFocus
              placeholder="Enter card title..."
              value={newCardTitle}
              onChange={(e) => onNewCardTitleChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  onSubmitCard();
                }
              }}
              className="w-full border border-slate-200 bg-white rounded-lg px-2.5 py-2 text-xs focus:ring-2 focus:ring-blue-600 focus:outline-none h-14 resize-none shadow-sm"
            />
            <div className="flex gap-1.5 justify-end">
              <button
                onClick={onSubmitCard}
                className="px-3 py-1.5 text-[11px] bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg shadow-sm"
              >
                Add
              </button>
              <button
                onClick={onCancelAddCard}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg border border-slate-200 bg-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
