import React, { useRef, useEffect } from "react";

// Serialize work across the feed. Pica itself processes tiles in parallel.
let queue = Promise.resolve();
let resizer;

async function downsample(image, width, height, scale, positionY) {
  if (!resizer) {
    const { default: pica } = await import("pica");
    resizer = pica({ concurrency: 2 });
  }
  // Match object-fit: cover without sampling the discarded margins.
  const w = Math.round(width / scale),
    h = Math.round(height / scale);
  const crop = await createImageBitmap(
    image,
    Math.round((image.naturalWidth - w) / 2),
    Math.round((image.naturalHeight - h) * positionY),
    w,
    h,
  );
  try {
    const output = document.createElement("canvas");
    output.width = width;
    output.height = height;
    return await resizer.resize(crop, output, { filter: "lanczos3" });
  } finally {
    crop.close();
  }
}

export function CoverImage({
  src,
  alt,
  positionY = 0.5,
  loading = "lazy",
  onError,
  onLoad,
  referrerPolicy,
}) {
  const original = useRef(null);
  const surface = useRef(null);
  useEffect(() => {
    const image = original.current,
      canvas = surface.current;
    if (
      !window.createImageBitmap ||
      !window.IntersectionObserver ||
      !window.ResizeObserver
    )
      return;
    let visible = false,
      revision = 0,
      timer;
    function reset() {
      clearTimeout(timer);
      ++revision;
      canvas.hidden = true;
      canvas.width = canvas.height = 0;
    }
    function schedule() {
      if (!visible || !image.naturalWidth || !image.crossOrigin) return;
      const rect = image.getBoundingClientRect();
      const width = Math.round(rect.width * devicePixelRatio);
      const height = Math.round(rect.height * devicePixelRatio);
      const scale = Math.max(
        width / image.naturalWidth,
        height / image.naturalHeight,
      );
      if (!width || !height || scale >= 0.9) {
        reset();
        return;
      }
      if (canvas.width === width && canvas.height === height && !canvas.hidden)
        return;
      reset();
      const job = revision;
      timer = setTimeout(() => {
        queue = queue
          .then(async () => {
            if (job !== revision) return;
            const output = await downsample(
              image,
              width,
              height,
              scale,
              positionY,
            );
            if (job !== revision) return;
            canvas.width = width;
            canvas.height = height;
            canvas.getContext("2d").drawImage(output, 0, 0);
            canvas.hidden = false;
          })
          .catch(() => {
            // Leave the original image visible if high-quality resizing is unavailable.
          });
      }, 60);
    }
    const size = new ResizeObserver(schedule);
    const viewport = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible) schedule();
        else reset();
      },
      { rootMargin: "300px" },
    );
    size.observe(image);
    viewport.observe(image);
    image.addEventListener("load", schedule);
    window.addEventListener("resize", schedule);
    return () => {
      viewport.disconnect();
      size.disconnect();
      window.removeEventListener("resize", schedule);
      image.removeEventListener("load", schedule);
      reset();
    };
  }, [src, positionY]);
  return (
    <>
      <img
        ref={original}
        crossOrigin="anonymous"
        onError={(event) => {
          // A host without CORS can still display its unmodified image.
          const image = event.currentTarget;
          if (image.crossOrigin) {
            image.removeAttribute("crossorigin");
            image.src = src;
          } else onError?.(event);
        }}
        loading={loading}
        onLoad={onLoad}
        referrerPolicy={referrerPolicy}
        decoding="async"
        src={src}
        alt={alt}
      />
      <canvas ref={surface} hidden aria-hidden="true" />
    </>
  );
}
