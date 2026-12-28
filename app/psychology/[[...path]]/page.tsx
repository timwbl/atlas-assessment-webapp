import { Suspense } from "react";
import { Workspace } from "@/components/psychology/Workspace";
import { Pending } from "@/components/ui/Pending";

export const metadata = {
  title: "ATLAS",
  description: "Persönlicher Übungsbereich",
  robots: { index: false, follow: false },
};
export default function Page() {
  return (
    <Suspense fallback={<Pending label="Anmeldung prüfen" />}>
      <Workspace />
    </Suspense>
  );
}
