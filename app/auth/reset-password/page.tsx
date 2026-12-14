import type { Metadata } from "next";
import { PasswordRecoveryClient } from "@/components/PasswordRecoveryClient";

export const metadata: Metadata = {
  title: "Passwort zurücksetzen · ATLAS",
  referrer: "no-referrer",
  robots: { index: false, follow: false }
};

export default function PasswordRecoveryPage() {
  return <PasswordRecoveryClient />;
}
