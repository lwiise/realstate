// Only this project's Supabase Storage may go through the image optimizer (a wildcard
// would let anyone resize any Supabase project's files at the site's expense).
const supabaseHost = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname;
  } catch {
    return "";
  }
})();

// Cloudflare R2 custom domain for photos and videos (https://media.mdkimmobilier.com).
const mediaHost = (() => {
  try {
    return new URL(process.env.MEDIA_PUBLIC_URL ?? "").hostname;
  } catch {
    return "";
  }
})();

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Type errors fail the build (they used to be ignored, hiding real bugs): a failed
  // deploy keeps the previous version online instead of shipping a broken page.
  poweredByHeader: false,
  // Lets lib/data.ts (also bundled for the browser) know the media host.
  env: { NEXT_PUBLIC_MEDIA_HOST: mediaHost },
  images: {
    // The large property photos (gallery + fullscreen) are rendered with `unoptimized`, so
    // they are still served exactly as uploaded — no resizing or recompression.
    // Small renditions (listing cards, thumbnails, avatars, page backgrounds) are resized
    // by the image CDN instead of sending multi-MB camera originals to phones.
    // Set DISABLE_IMAGE_OPTIMIZATION=true to serve every image as uploaded again.
    unoptimized: process.env.DISABLE_IMAGE_OPTIMIZATION === "true",
    qualities: [75, 85],
    // Keep in sync with OPTIMIZABLE_IMAGE_HOSTS in lib/data.ts (images from any other
    // host are served as-is instead of breaking).
    remotePatterns: [
      { protocol: "https", hostname: supabaseHost || "**.supabase.co", pathname: "/storage/v1/object/public/**" },
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "cdn.pixabay.com" },
      ...(mediaHost ? [{ protocol: "https", hostname: mediaHost }] : []),
    ],
  },
}

export default nextConfig
