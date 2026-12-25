import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Netlify's production context sets this non-secret build switch. Compile it
  // into the server handlers and the middleware together, including rollbacks.
  env: { ATLAS_EDITORIAL: process.env.ATLAS_EDITORIAL === "1" ? "1" : "0" },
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
    "/api/admin/profile-preview": ["./public/assessments/*.json"],
    "/api/assessments/[id]/export/questions-pdf": [
      "./assets/fonts/**/*",
      "./node_modules/pdfkit/js/data/**/*"
    ],
    "/api/assessments/[id]/export/solutions-pdf": [
      "./assets/fonts/**/*",
      "./node_modules/pdfkit/js/data/**/*"
    ],
    "/api/assessments/[id]/export/review-pdf": [
      "./assets/fonts/**/*",
      "./node_modules/pdfkit/js/data/**/*"
    ]
  }
};

export default nextConfig;
