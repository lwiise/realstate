"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Expand, Play, X } from "lucide-react";
import type { Locale } from "@/lib/cms-types";
import { SiteImage } from "@/components/site-image";

interface PropertyGalleryProps {
  images: string[];
  video?: string;
  /** Still image shown on the video before it plays. */
  videoPoster?: string;
  title: string;
  locale?: Locale;
  /** Localized "Sold"/"Rented" label, or undefined when the property is available. */
  statusBadge?: string;
}

type GalleryMedia = { type: "video" | "image"; src: string };

// Controls fade in on hover with a mouse, but stay visible on touch screens (no hover there).
const overlayControl =
  "opacity-100 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 focus-visible:opacity-100";
const hideScrollbar = "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

/**
 * Horizontal scroll-snap track: native swipe on phones, arrow buttons / thumbnails / keys
 * elsewhere. Reports the slide in view through onIndexChange.
 */
function useSnapTrack(count: number, onIndexChange: (index: number) => void) {
  const trackRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<number | null>(null);
  const frameRef = useRef<number | null>(null);

  const onScroll = useCallback(() => {
    if (frameRef.current != null) return;
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      const track = trackRef.current;
      if (!track || track.clientWidth === 0) return;
      const index = Math.min(count - 1, Math.max(0, Math.round(track.scrollLeft / track.clientWidth)));
      // While a programmatic smooth scroll runs, ignore the slides it passes through.
      if (targetRef.current != null) {
        if (index !== targetRef.current) return;
        targetRef.current = null;
      }
      onIndexChange(index);
    });
  }, [count, onIndexChange]);

  useEffect(
    () => () => {
      if (frameRef.current != null) window.cancelAnimationFrame(frameRef.current);
    },
    []
  );

  const scrollToIndex = useCallback((index: number, behavior: ScrollBehavior = "smooth") => {
    const track = trackRef.current;
    if (!track) return;
    targetRef.current = behavior === "smooth" ? index : null;
    track.scrollTo({ left: index * track.clientWidth, behavior });
    // Safety net in case the browser never reports the final position.
    if (behavior === "smooth") {
      window.setTimeout(() => {
        if (targetRef.current === index) targetRef.current = null;
      }, 1000);
    }
  }, []);

  return { trackRef, onScroll, scrollToIndex };
}

export function PropertyGallery({ images, video, videoPoster, title, locale = "fr", statusBadge }: PropertyGalleryProps) {
  const media = useMemo<GalleryMedia[]>(
    () => [
      ...(video ? [{ type: "video" as const, src: video }] : []),
      ...images.map((src) => ({ type: "image" as const, src })),
    ],
    [images, video]
  );
  const count = media.length;
  const firstImageIndex = video ? 1 : 0;
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const thumbsRef = useRef<HTMLDivElement>(null);
  const { trackRef, onScroll, scrollToIndex } = useSnapTrack(count, setCurrentIndex);

  const text = {
    empty: locale === "en" ? "No media available for this property." : "Aucun média disponible pour cette propriété.",
    previous: locale === "en" ? "Previous photo" : "Photo précédente",
    next: locale === "en" ? "Next photo" : "Photo suivante",
    fullscreen: locale === "en" ? "View fullscreen" : "Voir en plein écran",
    photo: locale === "en" ? "Photo" : "Photo",
    video: locale === "en" ? "Video" : "Vidéo",
    show: locale === "en" ? "Show" : "Afficher",
  };

  const goTo = useCallback(
    (index: number) => {
      const next = (index + count) % count;
      setCurrentIndex(next);
      scrollToIndex(next);
    },
    [count, scrollToIndex]
  );

  // Pause the video when it is swiped away.
  useEffect(() => {
    if (media[currentIndex]?.type !== "video") videoRef.current?.pause();
  }, [currentIndex, media]);

  // Keep the active thumbnail visible inside the strip (without scrolling the page).
  useEffect(() => {
    const strip = thumbsRef.current;
    const thumb = strip?.querySelector<HTMLElement>(`[data-index="${currentIndex}"]`);
    if (!strip || !thumb) return;
    const isVertical = strip.scrollHeight > strip.clientHeight && strip.scrollWidth <= strip.clientWidth;
    if (isVertical) {
      const top = thumb.offsetTop - (strip.clientHeight - thumb.offsetHeight) / 2;
      strip.scrollTo({ top, behavior: "smooth" });
    } else {
      const left = thumb.offsetLeft - (strip.clientWidth - thumb.offsetWidth) / 2;
      strip.scrollTo({ left, behavior: "smooth" });
    }
  }, [currentIndex]);

  const closeFullscreen = useCallback(
    (index: number) => {
      setIsFullscreen(false);
      setCurrentIndex(index);
      scrollToIndex(index, "auto");
    },
    [scrollToIndex]
  );

  if (count === 0) {
    return (
      <div className="flex aspect-[4/3] items-center justify-center bg-black text-sm text-white/60 sm:aspect-[16/10]">
        {text.empty}
      </div>
    );
  }

  const label = (index: number) =>
    media[index].type === "video" ? `${title} - ${text.video}` : `${title} - ${text.photo} ${video ? index : index + 1}`;

  return (
    <>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-4 lg:gap-4">
        {/* Main viewer */}
        <div className="group relative aspect-[4/3] overflow-hidden bg-black sm:aspect-[16/10] lg:col-span-3">
          <div
            ref={trackRef}
            onScroll={onScroll}
            tabIndex={0}
            aria-label={title}
            aria-roledescription="carousel"
            className={`flex h-full w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain outline-none ${hideScrollbar}`}
          >
            {media.map((item, index) => (
              <div
                key={`${item.type}-${item.src}-${index}`}
                className="relative h-full w-full shrink-0 snap-center snap-always"
                aria-roledescription="slide"
                aria-label={`${index + 1} / ${count}`}
              >
                {item.type === "video" ? (
                  <video
                    ref={videoRef}
                    src={item.src}
                    poster={videoPoster}
                    className="h-full w-full bg-black object-contain"
                    controls
                    playsInline
                    preload="metadata"
                    controlsList="nodownload"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsFullscreen(true)}
                    className="relative block h-full w-full cursor-zoom-in"
                    aria-label={`${text.fullscreen} - ${label(index)}`}
                  >
                    {/* Large photos are shown exactly as uploaded (no recompression). */}
                    <SiteImage
                      src={item.src}
                      alt={label(index)}
                      fill
                      unoptimized
                      sizes="(min-width: 1024px) 75vw, 100vw"
                      className="object-cover"
                      priority={index === firstImageIndex}
                      fetchPriority={index === firstImageIndex ? "high" : undefined}
                      loading={index === firstImageIndex ? undefined : "lazy"}
                    />
                  </button>
                )}
              </div>
            ))}
          </div>

          {count > 1 ? (
            <>
              <button
                type="button"
                onClick={() => goTo(currentIndex - 1)}
                className={`absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center bg-black/50 text-white backdrop-blur-sm transition hover:bg-gold hover:text-black sm:left-4 sm:h-12 sm:w-12 ${overlayControl}`}
                aria-label={text.previous}
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button
                type="button"
                onClick={() => goTo(currentIndex + 1)}
                className={`absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center bg-black/50 text-white backdrop-blur-sm transition hover:bg-gold hover:text-black sm:right-4 sm:h-12 sm:w-12 ${overlayControl}`}
                aria-label={text.next}
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </>
          ) : null}

          {media[currentIndex]?.type === "image" ? (
            <button
              type="button"
              onClick={() => setIsFullscreen(true)}
              className={`absolute right-2 top-2 flex h-10 w-10 items-center justify-center bg-black/50 text-white backdrop-blur-sm transition hover:bg-gold hover:text-black sm:right-4 sm:top-4 ${overlayControl}`}
              aria-label={text.fullscreen}
            >
              <Expand className="h-4 w-4" />
            </button>
          ) : null}

          <div
            className={`pointer-events-none absolute left-3 bg-black/60 px-3 py-1.5 text-sm text-white backdrop-blur-sm sm:left-4 ${
              media[currentIndex]?.type === "video" ? "top-3 sm:top-4" : "bottom-3 sm:bottom-4"
            }`}
            aria-live="polite"
          >
            {currentIndex + 1} / {count}
          </div>

          {statusBadge ? (
            <div className="pointer-events-none absolute left-3 top-3 bg-red-600 px-3 py-1.5 text-xs font-medium tracking-wide text-white sm:left-4 sm:top-4">
              {statusBadge}
            </div>
          ) : null}
        </div>

        {/* Thumbnails: every photo, scrollable (a row on phones, a column on desktop) */}
        {count > 1 ? (
          <div className="relative lg:col-span-1">
            <div
              ref={thumbsRef}
              className={`flex gap-2 overflow-x-auto pb-1 lg:absolute lg:inset-0 lg:grid lg:auto-rows-max lg:grid-cols-2 lg:content-start lg:gap-3 lg:overflow-y-auto lg:overflow-x-hidden lg:pb-0 lg:pr-1 ${hideScrollbar}`}
            >
              {media.map((item, index) => (
                <button
                  key={`thumb-${item.type}-${item.src}-${index}`}
                  type="button"
                  data-index={index}
                  onClick={() => goTo(index)}
                  aria-label={`${text.show} ${label(index)}`}
                  aria-current={currentIndex === index ? "true" : undefined}
                  className={`relative h-16 w-24 shrink-0 overflow-hidden bg-black transition-opacity sm:h-20 sm:w-28 lg:aspect-[4/3] lg:h-auto lg:w-full ${
                    currentIndex === index ? "opacity-100 ring-2 ring-inset ring-gold" : "opacity-70 hover:opacity-100"
                  }`}
                >
                  {item.type === "video" ? (
                    <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/70 text-xs text-white">
                      <Play className="h-5 w-5 fill-gold text-gold" />
                      {text.video}
                    </span>
                  ) : (
                    <SiteImage
                      src={item.src}
                      alt=""
                      fill
                      sizes="(min-width: 1024px) 160px, 112px"
                      className="object-cover"
                    />
                  )}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {isFullscreen ? (
        <FullscreenViewer
          media={media}
          startIndex={currentIndex}
          label={label}
          locale={locale}
          onClose={closeFullscreen}
        />
      ) : null}
    </>
  );
}

interface FullscreenViewerProps {
  media: GalleryMedia[];
  startIndex: number;
  label: (index: number) => string;
  locale: Locale;
  onClose: (index: number) => void;
}

function FullscreenViewer({ media, startIndex, label, locale, onClose }: FullscreenViewerProps) {
  const count = media.length;
  const [index, setIndex] = useState(startIndex);
  const indexRef = useRef(startIndex);
  const closeRef = useRef<HTMLButtonElement>(null);
  const handleIndexChange = useCallback((next: number) => {
    indexRef.current = next;
    setIndex(next);
  }, []);
  const { trackRef, onScroll, scrollToIndex } = useSnapTrack(count, handleIndexChange);

  const goTo = useCallback(
    (next: number) => {
      const wrapped = (next + count) % count;
      handleIndexChange(wrapped);
      scrollToIndex(wrapped);
    },
    [count, handleIndexChange, scrollToIndex]
  );

  // Open on the photo that was showing.
  useLayoutEffect(() => {
    scrollToIndex(startIndex, "auto");
  }, [scrollToIndex, startIndex]);

  // Lock page scroll, support Escape / arrow keys, and restore focus on close.
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose(indexRef.current);
      else if (event.key === "ArrowLeft") goTo(indexRef.current - 1);
      else if (event.key === "ArrowRight") goTo(indexRef.current + 1);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [goTo, onClose]);

  const text = {
    close: locale === "en" ? "Close fullscreen" : "Fermer le plein écran",
    previous: locale === "en" ? "Previous photo" : "Photo précédente",
    next: locale === "en" ? "Next photo" : "Photo suivante",
  };

  return (
    <div className="fixed inset-0 z-50 bg-black" role="dialog" aria-modal="true" aria-label={label(index)}>
      <div
        ref={trackRef}
        onScroll={onScroll}
        className={`flex h-full w-full snap-x snap-mandatory overflow-x-auto overscroll-contain ${hideScrollbar}`}
      >
        {media.map((item, itemIndex) => (
          <div
            key={`full-${item.type}-${item.src}-${itemIndex}`}
            className="relative flex h-full w-full shrink-0 snap-center snap-always items-center justify-center p-2 sm:p-8"
          >
            {item.type === "video" ? (
              <video
                src={item.src}
                className="max-h-full max-w-full"
                controls
                playsInline
                preload="none"
                controlsList="nodownload"
              />
            ) : Math.abs(itemIndex - index) <= 1 ? (
              // Only the current and neighbouring photos are mounted, so opening the
              // viewer never downloads the whole gallery at full resolution.
              <div className="relative h-full w-full">
                <SiteImage
                  src={item.src}
                  alt={label(itemIndex)}
                  fill
                  unoptimized
                  sizes="100vw"
                  className="object-contain"
                />
              </div>
            ) : null}
          </div>
        ))}
      </div>

      <button
        ref={closeRef}
        type="button"
        onClick={() => onClose(indexRef.current)}
        className="absolute right-3 top-3 flex h-12 w-12 items-center justify-center bg-white/10 text-white transition-colors hover:bg-gold hover:text-black sm:right-4 sm:top-4"
        aria-label={text.close}
      >
        <X className="h-6 w-6" />
      </button>

      {count > 1 ? (
        <>
          <button
            type="button"
            onClick={() => goTo(index - 1)}
            className="absolute left-2 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center bg-white/10 text-white transition-colors hover:bg-gold hover:text-black sm:left-4 sm:h-14 sm:w-14"
            aria-label={text.previous}
          >
            <ChevronLeft className="h-8 w-8" />
          </button>
          <button
            type="button"
            onClick={() => goTo(index + 1)}
            className="absolute right-2 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center bg-white/10 text-white transition-colors hover:bg-gold hover:text-black sm:right-4 sm:h-14 sm:w-14"
            aria-label={text.next}
          >
            <ChevronRight className="h-8 w-8" />
          </button>
        </>
      ) : null}

      <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 bg-white/10 px-4 py-2 text-sm text-white">
        {index + 1} / {count}
      </div>
    </div>
  );
}
