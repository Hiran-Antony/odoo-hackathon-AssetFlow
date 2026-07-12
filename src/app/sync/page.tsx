"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";

export default function SyncPage() {
  const router = useRouter();

  useEffect(() => {
    // Generate the legacy assetflow_token from the NextAuth session
    api("/api/auth/sync").then((r) => {
      if (r.ok) {
        // Redirect to the dashboard once the token is set
        router.push("/dashboard");
        router.refresh();
      } else {
        router.push("/login?error=sync_failed");
      }
    }).catch(() => {
      router.push("/login?error=network");
    });
  }, [router]);

  return (
    <div className="flex h-screen items-center justify-center bg-bg">
      <div className="flex flex-col items-center gap-4">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent"></div>
        <p className="text-sm text-slate-400">Authenticating workspace...</p>
      </div>
    </div>
  );
}
