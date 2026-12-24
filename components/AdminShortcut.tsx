"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AtlasIcon } from "./AtlasIcon";
import styles from "./AdminShortcut.module.css";

export function AdminShortcut({ admin }: { admin: boolean }) {
  const router = useRouter();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey && event.altKey && event.key.toLowerCase() === "a") {
        event.preventDefault();
        router.push("/admin");
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router]);

  // The member status comes from the server. AdminGate still verifies access.
  if (!admin) return null;
  return <Link className={styles.admin} href="/admin" prefetch={false}
    title="Admin-Menü öffnen" aria-keyshortcuts="Control+Alt+A">
    <AtlasIcon name="shield" size={17} aria-hidden/>
    Admin
  </Link>;
}
