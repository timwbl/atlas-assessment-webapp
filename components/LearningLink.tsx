"use client";

import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";
import { beginCatalogNavigation, beginStudyNavigation } from "@/lib/assessmentClient";
import { getStoredSession } from "@/lib/supabaseClient";
import { readTab, resolveTerm, type Term } from "@/lib/learningLocation";
import { examTerms } from "@/lib/examSemester";
import { practiceCatalogId } from "@/lib/studyProgram";
import { useUserStudyContext } from "./study/UserStudyProvider";
import styles from "./LearningLink.module.css";

function Pending() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span className={styles.pending} role="status">
      Wird geöffnet
    </span>
  ) : null;
}

// Menus, exercises and search results use the same navigation behaviour on
// touch, mouse and keyboard. Never fetch targets just for entering the viewport.
export default function LearningLink(props: Omit<ComponentProps<typeof Link>, "onNavigate">) {
  if (typeof props.href === "string" && props.href.startsWith("/psychology"))
    return <Link {...props} prefetch={false} data-learning-link="">{props.children}<Pending /></Link>;
  return <StudyLink {...props}/>;
}

function StudyLink({
  children,
  href,
  ...props
}: Omit<ComponentProps<typeof Link>, "onNavigate">) {
  const { settings,contentSettings } = useUserStudyContext();
  function navigate() {
    if (typeof href !== "string" || !href.startsWith("/")) return;
    const url = new URL(href, window.location.href);
    if (url.origin !== location.origin || url.href === location.href) return;
    if (url.pathname === "/assessments") {
      const owner = getStoredSession()?.user.id || "";
      const term = resolveTerm(url.searchParams, settings, readTab<Term>(owner, "term"));
      const semester = term.year === "year4" ? "EKP" : term.semester;
      if (semester) beginCatalogNavigation(semester);
    } else if (["/","/progress","/train","/progress/exams"].includes(url.pathname)) {
      const profile = url.pathname==="/train" || url.pathname==="/progress" ? contentSettings : settings;
      const term = url.pathname==="/progress/exams" && examTerms.find(t=>t.id===url.searchParams.get("term"));
      const semester = term ? practiceCatalogId(term.semester,term.year) : practiceCatalogId(profile.semester, profile.studyYear);
      if (semester) beginCatalogNavigation(semester);
    } else {
      const match = /^\/(?:assessment|quiz)\/(assessment_[a-zA-Z0-9_-]+)$/.exec(url.pathname);
      if (match) beginStudyNavigation(match[1], url.pathname.startsWith("/assessment/"));
    }
  }
  return (
    <Link {...props} href={href} prefetch={false} onNavigate={navigate} data-learning-link="">
      {children}
      <Pending />
    </Link>
  );
}
