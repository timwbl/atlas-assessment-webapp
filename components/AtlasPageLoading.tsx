"use client";

import { Pending } from "@/components/ui/Pending";
import { usePathname } from "next/navigation";
import styles from "./AtlasPageLoading.module.css";

export function AtlasPageLoading({ title }: { title?: string }) {
  const pathname = usePathname();
  const area =
    pathname === "/"
      ? "Übersicht"
      : pathname.startsWith("/quiz/")
        ? "Runde"
        : pathname === "/assessments"
          ? "Übungen"
          : pathname.startsWith("/assessment/")
            ? "Vorlesung"
            : pathname.startsWith("/downloads")
              ? "Unterlagen"
              : pathname === "/train"
                ? "Training"
                : pathname.startsWith("/progress")
                  ? "Fortschritt"
                  : pathname === "/altfragen"
                    ? "Altfragen"
                    : "ATLAS";
  return (
    <main id="top" className={area === "Runde" ? styles.loading : "shell " + styles.loading} aria-busy="true" data-area={area}>
      <Pending shape="panel" label={title || area + " laden"} />
    </main>
  );
}
