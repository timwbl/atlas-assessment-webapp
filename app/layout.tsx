import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppChrome } from "@/components/AppChrome";
import { AtlasAccountGate } from "@/components/AtlasAccountGate";
import { ChunkRecovery } from "@/components/ChunkRecovery";
import { CompanionProvider } from "@/components/companion/CompanionProvider";
import { UserStudyProvider } from "@/components/study/UserStudyProvider";
import { ATLAS_LOGO_SRC } from "@/lib/brandAssets";
import { APP_VERSION } from "@/lib/appVersion";
import "./globals.css";
import "./atlas-design-system.css";
import "./atlas-interface.css";

export const metadata: Metadata = {
  title: "ATLAS",
  description: "Ruhige Lern- und Übungs-App für medizinische Vorlesungen.",
  // Only the public homepage opts in. Signed-out views of study routes share the login form.
  robots: { index: false, follow: false },
  manifest: "/manifest.webmanifest",
  other: {
    "application-version": APP_VERSION
  },
  icons: {
    icon: [
      { url: ATLAS_LOGO_SRC, type: "image/svg+xml" },
      { url: "/icons/atlas-192.png", sizes: "192x192", type: "image/png" }
    ],
    shortcut: ATLAS_LOGO_SRC,
    apple: "/icons/atlas-192.png"
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "ATLAS"
  }
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f7" },
    { media: "(prefers-color-scheme: dark)", color: "#111214" }
  ]
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="de" data-app-version={APP_VERSION} suppressHydrationWarning>
      <body>
        <ChunkRecovery />
        <AtlasAccountGate separate={children}>
          <UserStudyProvider>
            <CompanionProvider>
              <AppChrome>{children}</AppChrome>
            </CompanionProvider>
          </UserStudyProvider>
        </AtlasAccountGate>
      </body>
    </html>
  );
}
