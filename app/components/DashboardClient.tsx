"use client";

import {
  useState,
  useEffect,
  useCallback,
  useRef,
  SetStateAction,
} from "react";
import { createClient } from "@/lib/supabase/client";
import BookmarkForm from "@/app/components/BookmarkForm";
import BookmarkItem from "@/app/components/BookmarkItem";
import type { RealtimeChannel } from "@supabase/supabase-js";
import Image from "next/image";

interface Bookmark {
  id: string;
  title: string;
  url: string;
  user_id: string;
  created_at: string;
}

interface DashboardClientProps {
  user: {
    id: string;
    email: string;
    fullName: string;
    avatarUrl: string;
  };
  initialBookmarks: Bookmark[];
}

export default function DashboardClient({
  user,
  initialBookmarks,
}: DashboardClientProps) {
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(initialBookmarks);
  const [realtimeStatus, setRealtimeStatus] = useState<string>("connecting");
  const channelRef = useRef<RealtimeChannel | null>(null);

  // Stable add function
  const addBookmark = useCallback((bookmark: Bookmark) => {
    setBookmarks((prev) => {
      if (prev.some((b) => b.id === bookmark.id)) return prev;
      return [bookmark, ...prev];
    });
  }, []);

  // Stable remove function
  const removeBookmark = useCallback((id: string) => {
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
  }, []);

  // Setup realtime
  useEffect(() => {
    const supabase = createClient();

    const setupRealtime = async () => {
      // Ensure we have an active session for the realtime connection
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        console.error("No session found for realtime");
        return;
      }

      // Clean up any existing channel
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
      }

      const channel = supabase
        .channel(`bookmarks-realtime-${user.id}-${Date.now()}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "bookmarks",
            filter: `user_id=eq.${user.id}`,
          },
          (payload: { new: Bookmark }) => {
            console.log("✅ Realtime INSERT:", payload.new);
            addBookmark(payload.new as Bookmark);
          },
        )
        .on(
          "postgres_changes",
          {
            event: "DELETE",
            schema: "public",
            table: "bookmarks",
          },
          (payload: { old: { id?: string } }) => {
            console.log("✅ Realtime DELETE:", payload.old);
            const old = payload.old as { id?: string };
            if (old.id) {
              removeBookmark(old.id);
            }
          },
        )
        .subscribe((status: SetStateAction<string>, err: string) => {
          console.log("📡 Realtime status:", status);
          if (err) console.error("Realtime error:", err);
          setRealtimeStatus(status);
        });

      channelRef.current = channel;
    };

    setupRealtime();

    return () => {
      if (channelRef.current) {
        const supabase = createClient();
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, [user.id, addBookmark, removeBookmark]);

  // Called immediately when user adds bookmark in THIS tab
  const handleBookmarkAdded = useCallback(
    (bookmark: Bookmark) => {
      addBookmark(bookmark);
    },
    [addBookmark],
  );

  // Delete handler with optimistic update
  const handleDelete = async (id: string) => {
    removeBookmark(id);
    const supabase = createClient();
    const { error } = await supabase.from("bookmarks").delete().eq("id", id);

    if (error) {
      console.error("Delete failed:", error);
      // Rollback - refetch
      const { data } = await supabase
        .from("bookmarks")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });
      if (data) setBookmarks(data);
    }
  };

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    window.location.href = "/login";
  };

  return (
    <div className="min-h-screen">
      {/* Header */}
      <header className="border-b border-gray-800 bg-gray-900/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-blue-600 rounded-lg flex items-center justify-center">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5 text-white"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"
                />
              </svg>
            </div>
            <h1 className="text-xl font-bold text-white">Smart Bookmarks</h1>
          </div>
          <div className="flex items-center gap-4">
            {/* Realtime indicator */}
            <div className="flex items-center gap-1.5">
              <div
                className={`w-2 h-2 rounded-full ${
                  realtimeStatus === "SUBSCRIBED"
                    ? "bg-green-500"
                    : realtimeStatus === "CHANNEL_ERROR"
                      ? "bg-red-500"
                      : "bg-yellow-500 animate-pulse"
                }`}
              />
              <span className="text-xs text-gray-500 hidden sm:inline">
                {realtimeStatus === "SUBSCRIBED"
                  ? "Live"
                  : realtimeStatus === "CHANNEL_ERROR"
                    ? "Disconnected"
                    : "Connecting..."}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {user.avatarUrl && (
                <Image
                  width={32}
                  height={32}
                  src={user.avatarUrl}
                  alt="Avatar"
                  className="w-8 h-8 rounded-full"
                  referrerPolicy="no-referrer"
                />
              )}
              <span className="text-sm text-gray-300 hidden sm:inline">
                {user.fullName || user.email}
              </span>
            </div>
            <button
              onClick={handleSignOut}
              className="text-sm text-gray-400 hover:text-white bg-gray-800 hover:bg-gray-700 px-3 py-1.5 rounded-lg transition-colors"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="max-w-4xl mx-auto px-4 py-8">
        <BookmarkForm onBookmarkAdded={handleBookmarkAdded} />

        {bookmarks.length === 0 ? (
          <div className="text-center py-16">
            <div className="w-16 h-16 bg-gray-800 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-8 w-8 text-gray-600"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.5}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"
                />
              </svg>
            </div>
            <h3 className="text-lg font-medium text-gray-400 mb-1">
              No bookmarks yet
            </h3>
            <p className="text-gray-600">
              Add your first bookmark above to get started.
            </p>
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-white">
                Your Bookmarks
              </h2>
              <span className="text-sm text-gray-500">
                {bookmarks.length} bookmark
                {bookmarks.length !== 1 ? "s" : ""}
              </span>
            </div>
            <div className="space-y-3">
              {bookmarks.map((bookmark) => (
                <BookmarkItem
                  key={bookmark.id}
                  bookmark={bookmark}
                  onDelete={handleDelete}
                />
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
