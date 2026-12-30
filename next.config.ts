import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: { ATLAS_EDITORIAL: process.env.ATLAS_EDITORIAL === "1" ? "1" : "0" },
  // Resolve direct JSON URLs through the same source projection as the API.
  // beforeFiles matters: the historic byte-identical inputs live in public/.
  async rewrites() {
    return {
      beforeFiles: [{source:"/assessments/:file.json",destination:"/api/assessments/files/:file"}],
      afterFiles: [],fallback: []
    };
  },
  async headers() {
    return [
      {
        source: "/:section(api|assessments|question-images|images)/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }]
      },
      ...["/datenschutz", "/nutzungsbedingungen", "/abo"].map(source => ({
        source,
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" }
        ]
      })),
      {
        source: "/atlas-logo.svg",
        headers: [{ key: "Cache-Control", value: "public, max-age=3600" }]
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" }
        ]
      },
      {
        source: "/admin",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }
        ]
      }
    ];
  },
  outputFileTracingIncludes: {
    "/api/assessments/**": ["./.atlas-build/assessments.json", "./.atlas-build/j3-hs26/*.json", "./.atlas-build/j3-hs26/*.json.gz", "./public/assessments/*.json"],
    "/api/admin/profile-preview": ["./public/assessments/*.json", "./.atlas-build/j3-hs26/*.json", "./.atlas-build/j3-hs26/*.json.gz"],
    "/api/assessments/[id]/export/questions-pdf": [
      "./public/question-images/*",
      "./public/images/assessments/*",
      "./assets/fonts/**/*",
      "./node_modules/pdfkit/js/data/**/*"
    ],
    "/api/assessments/[id]/export/solutions-pdf": [
      "./public/question-images/*",
      "./public/images/assessments/*",
      "./assets/fonts/**/*",
      "./node_modules/pdfkit/js/data/**/*"
    ],
    "/api/assessments/[id]/export/review-pdf": [
      "./public/question-images/*",
      "./public/images/assessments/*",
      "./assets/fonts/**/*",
      "./node_modules/pdfkit/js/data/**/*"
    ]
  }
};

export default nextConfig;
