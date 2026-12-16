import type { Metadata } from "next";
import { ResponsiveLearningRoute } from "@/components/responsive/ResponsiveLearningRoute";
import { HOME_SUMMARY, HOME_URL } from "@/lib/publicHome";

const title = "ATLAS – MC-Fragen für das Medizinstudium in Bern";

export const metadata: Metadata = {
  title,
  description: HOME_SUMMARY,
  alternates: { canonical: HOME_URL },
  robots: { index: true, follow: true },
  verification: { google: "pEsXw_fqi7kLdMc4vl0dLorw9Ftk3stampTg_CPi2zs" },
  openGraph: {
    type: "website", locale: "de_CH", siteName: "ATLAS",
    title, description: HOME_SUMMARY, url: HOME_URL
  }
};

export default function Home() {
  return <ResponsiveLearningRoute mobileView="home" />;
}
