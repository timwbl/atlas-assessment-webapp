import { Suspense } from "react";
import { PSYCHOLOGY_LOGO_SRC } from "@/lib/brandAssets";
import { Workspace } from "@/components/psychology/Workspace";
import { Pending } from "@/components/ui/Pending";

export const metadata = {
  title: "ATLAS",
  description: "Persönlicher Übungsbereich",
  robots: { index: false, follow: false },
  icons: {
    icon: { url: PSYCHOLOGY_LOGO_SRC, type: "image/svg+xml", sizes: "any" },
    shortcut: PSYCHOLOGY_LOGO_SRC,
  },
};
export default function Page() {
  return (
    <Suspense fallback={<Pending label="Anmeldung prüfen" />}>
      <Workspace />
    </Suspense>
  );
}
