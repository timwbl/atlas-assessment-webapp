"use client";

import { useContext } from "react";
import type { UserStudySettings } from "@/lib/studyProgram";
import { examCountdown } from "@/lib/examCountdown";
import { BrandContext } from "./BrandContext";
import { AtlasIcon } from "./AtlasIcon";
import { ChristmasGarland } from "./ChristmasDecorations";
import { useExamClock } from "./ExamProgress";
import { useUserStudyContext } from "./study/UserStudyProvider";
import christmas from "./ChristmasDecorations.module.css";
import styles from "./DashboardHeader.module.css";

const today = new Intl.DateTimeFormat("de-CH", {
  timeZone: "Europe/Zurich", weekday: "long", day: "numeric", month: "long"
});

export function DashboardHeader({ name, mobile = false }: { name: string; mobile?: boolean }) {
  const { settings } = useUserStudyContext();
  return <DashboardHeading name={name} settings={settings} mobile={mobile} />;
}

export function DashboardHeading({ name, settings, mobile, preview = false }: {
  name: string; settings: UserStudySettings; mobile: boolean; preview?: boolean;
}) {
  const { variant } = useContext(BrandContext);
  const now = useExamClock();
  const exam = examCountdown(settings, now);
  const day = <p className="eyebrow">{today.format(now)}</p>;
  const garland = <ChristmasGarland preview={preview} accent={variant === "heart" ? "pink" : "gold"} />;
  const greeting = <h1>{name ? `Hallo ${name}` : "Deine Lernübersicht"}</h1>;
  const timer = exam && (
    <div className={styles.timer} role="status">
      <span className={styles.exam}><AtlasIcon name="calendar" size={16} />{exam.label}</span>
      <time dateTime={exam.date}>{exam.dateLabel}<span className={styles.year}> {exam.date.slice(0, 4)}</span></time>
      <span className={styles.remaining}>{exam.remaining}</span>
    </div>
  );

  return mobile ? (
    <header className="mobile-action-header">
      <div className={christmas.mobileGreeting}>{day}{garland}</div>
      {greeting}
      {timer}
    </header>
  ) : (
    <header className={`atlas-dashboard-hero ${styles.desktop}`}>
      <div>{day}{greeting}</div>
      {garland}
      {timer}
    </header>
  );
}
