import withSerwistInit from "@serwist/next";
import { PRECACHE_PUBLIC_PATTERNS } from "./lib/pwa/precache-public.mjs";

// PWA (mootech-fe#285 phase 1). Serwist replaces the unmaintained next-pwa (ฟีมเคาะ). It compiles
// sw.ts → public/sw.js at build time and injects the precache manifest.
//   • disable in dev: the SW would cache dev assets and fight HMR. Verify the SW via `next build &&
//     next start` (that is also the real ship path). `next dev` stays SW-free.
//   • register: false → we register in pages/_app.tsx ourselves (Pages Router, explicit control).
//   • globPublicPatterns: the default precaches all of public/ (about 130 MB of images per new browser context).
//     Only the manifest and icons are listed; see lib/pwa/precache-public.mjs.
const withSerwist = withSerwistInit({
  swSrc: "sw.ts",
  swDest: "public/sw.js",
  globPublicPatterns: PRECACHE_PUBLIC_PATTERNS,
  disable: process.env.NODE_ENV === "development",
  register: false,
});

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // คอร์สปฏิทินอยู่ที่ /course/calendar — ทางลัดที่คนชอบพิมพ์ (/v2/course, /course) พาไปหน้าเดียวกัน
  async redirects() {
    return [
      { source: "/v2/course", destination: "/course/calendar", permanent: false },
      { source: "/v2/course/:path*", destination: "/course/calendar/:path*", permanent: false },
      { source: "/course", destination: "/course/calendar", permanent: false },
    ];
  },
  // WebP from the same image URLs (CIEL mumate-image-weight-001): a browser whose Accept says image/webp gets
  // the <file>.webp twin that scripts/webp-siblings.ts writes before the build; crawlers and old webviews get
  // the PNG/JPEG. beforeFiles, because a public/ file otherwise answers before any rewrite is looked at.
  // Every PNG/JPEG under public/images has a twin (the script exits 1 otherwise), so the rewrite never 404s.
  // Only where the twins exist: the Dockerfile writes them and sets WEBP_TWINS=1 for `next build`. A dev machine
  // (`next dev`, or a local build without the script) has no twins and keeps plain PNGs instead of 404s.
  async rewrites() {
    // หน้าขาย MU MY PLAN 2027 เป็น HTML นิ่งที่ scripts/build-planner-sales.ts สร้าง
    const planner = { source: "/planner", destination: "/planner/index.html" };
    if (process.env.WEBP_TWINS !== "1") return [planner];
    return {
      afterFiles: [planner],
      beforeFiles: [
        {
          source: "/images/:path(.*\\.(?:png|jpg|jpeg|PNG|JPG|JPEG))",
          has: [{ type: "header", key: "accept", value: ".*image/webp.*" }],
          destination: "/images/:path.webp",
        },
      ],
    };
  },
  // The same URL now answers in two formats, so any cache between us and the browser must key on Accept.
  async headers() {
    return [
      {
        source: "/images/:path(.*\\.(?:png|jpg|jpeg|PNG|JPG|JPEG))",
        headers: [{ key: "Vary", value: "Accept" }],
      },
    ];
  },
  // Container build only (mumate-infra-move-001 slice 1): the Dockerfile sets NEXT_OUTPUT_STANDALONE=1 so
  // `next build` also emits .next/standalone (server.js + traced node_modules) for `node server.js` in the
  // image. Deliberately NOT unconditional — the Vercel build keeps exactly the output it has today.
  output: process.env.NEXT_OUTPUT_STANDALONE === "1" ? "standalone" : undefined,
  publicRuntimeConfig: {
    NEXT_STATIC_ENV: process.env.ENVIRONMENT,
    NEXT_STATIC_HOST: process.env.HOST,
    NEXT_STATIC_NEXTAUTH_URL: process.env.NEXTAUTH_URL,
  },
  images: {
    unoptimized: true,
    domains: [
      "cdn.phoenix-stark.com",
      "profile.line-scdn.net",
      "s3-ps-cdn.s3.ap-southeast-1.amazonaws.com",
      "down-th.img.susercontent.com",
      "lh3.googleusercontent.com",
      "pbs.twimg.com",
      "scontent.fbkk8-3.fna.fbcdn.net",
      "api.omise.co",
      "n8n.chatify.cloud"
    ],
  },
};

export default withSerwist(nextConfig);
