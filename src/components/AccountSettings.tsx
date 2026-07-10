import React, { useState } from "react";
import { X, User as UserIcon, Image as ImageIcon, Check } from "lucide-react";
import { useAuth } from "../contexts/AuthContext.tsx";
import { api } from "../services/api.ts";

interface AccountSettingsProps {
  onClose: () => void;
}

export default function AccountSettings({ onClose }: AccountSettingsProps) {
  const { dbUser, refreshProfile } = useAuth();
  const [name, setName] = useState(dbUser?.name || "");
  const [photoUrl, setPhotoUrl] = useState(dbUser?.photoUrl || "");
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSuccess(false);

    try {
      const response = await api.put("/users/profile", {
        name: name.trim() || null,
        photoUrl: photoUrl.trim() || null,
      });

      if (response.data?.success) {
        await refreshProfile();
        setSuccess(true);
        setTimeout(() => {
          setSuccess(false);
          onClose();
        }, 1200);
      }
    } catch (err) {
      console.error("Error updating profile:", err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-xs flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 w-[450px] space-y-5 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex justify-between items-center pb-2 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-900">Profile & Settings</h3>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-0.5 rounded"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Avatar Preview */}
          <div className="flex items-center gap-4 bg-slate-50 p-3 rounded-xl border border-slate-100">
            {photoUrl ? (
              <img
                src={photoUrl}
                alt="Avatar preview"
                className="h-12 w-12 rounded-full object-cover ring-2 ring-blue-500 bg-white"
                onError={() => setPhotoUrl("")}
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="h-12 w-12 rounded-full bg-blue-600 text-white font-semibold text-lg flex items-center justify-center">
                {name?.charAt(0).toUpperCase() || "?"}
              </div>
            )}
            <div>
              <p className="text-xs font-semibold text-slate-800">Profile Card Preview</p>
              <p className="text-[10px] text-slate-500">{dbUser?.email}</p>
            </div>
          </div>

          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
              Display Name
            </label>
            <div className="relative">
              <input
                type="text"
                required
                placeholder="Enter your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
              <UserIcon className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            </div>
          </div>

          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
              Profile Photo URL
            </label>
            <div className="relative">
              <input
                type="url"
                placeholder="https://images.unsplash.com/... or paste image address"
                value={photoUrl}
                onChange={(e) => setPhotoUrl(e.target.value)}
                className="w-full border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
              <ImageIcon className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            </div>
            <p className="text-[9px] text-slate-400 mt-1 leading-normal">
              Provide an image URL to customize your workspace avatar. Leaving it blank uses default initial avatars.
            </p>
          </div>

          {success && (
            <p className="text-[11px] text-emerald-600 font-semibold bg-emerald-50 border border-emerald-100 p-2.5 rounded-lg flex items-center gap-1.5">
              <Check className="h-4 w-4" />
              Settings updated successfully!
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs text-slate-500 hover:bg-slate-100 rounded-lg transition-colors font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold shadow-sm transition-colors flex items-center gap-1.5"
            >
              {saving ? "Saving..." : "Save Settings"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
