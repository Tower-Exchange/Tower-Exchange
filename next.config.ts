import type { NextConfig } from "next";

const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Hinkal's ffjavascript uses web-worker's self-referencing Node worker.
  // Leave its Node entry external to avoid Turbopack 16.1.1 tracing it as a
  // bundled file; the browser entry is still bundled for private swaps.
  serverExternalPackages: ["@dzapio/sdk", "web-worker"],
  images: {
    domains: [
      "udebjfrhnwqoawziuhgu.supabase.co", // Supabase storage domain
      "tower-exchange.vercel.app", // Production domain
      "localhost",
      "127.0.0.1",
    ],
  },
  async headers() {
    return [
      {
        source: "/",
        headers: SECURITY_HEADERS,
      },
      {
        source: "/:path*",
        headers: SECURITY_HEADERS,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/mcp",
        destination: "https://169-58-244-12.sslip.io/mcp",
      },
      {
        source: "/v1/human-proof/:path*",
        destination: "https://169-58-244-12.sslip.io/v1/human-proof/:path*",
      },
      // Sign-in for ChatGPT / Claude connectors on www.tower.exchange/mcp.
      // The OAuth standard makes apps look these two up at the site root;
      // everything else (authorize/token/register, the wallet sign-in and
      // swap-confirm pages) lives under /mcp-app/, all served by tower-mcp.
      ...[
        "/.well-known/oauth-protected-resource",
        "/.well-known/oauth-protected-resource/:path*",
        "/.well-known/oauth-authorization-server",
        "/mcp-app/:path*",
      ].map((source) => ({
        source,
        destination: `https://169-58-244-12.sslip.io${source}`,
      })),
    ];
  },
};

export default nextConfig;
