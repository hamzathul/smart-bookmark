import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import AuthButton from "../components/AuthButton";

export default async function LoginPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="bg-gray-900 border border-gray-800 rounded-2xl p-10 max-w-md w-full mx-4 text-center shadow-2xl">
        <div className="mb-8">
          <div className="w-16 h-16 bg-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-8 w-8 text-white"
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
          <h1 className="text-3xl font-bold text-white mb-2">
            Smart Bookmarks
          </h1>
          <p className="text-gray-400">
            Save, organize, and access your bookmarks from anywhere in
            real-time.
          </p>
        </div>
        <AuthButton />
        <p className="text-xs text-gray-500 mt-6">
          Sign in securely with your Google account. No passwords needed.
        </p>
      </div>
    </div>
  );
}
