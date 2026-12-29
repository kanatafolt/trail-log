export const defaults = Object.freeze({
  format: "webp",
  maxEdge: 1920,
  quality: 0.8,
  targetBytes: 400 * 1024,
});

const types = { webp: "image/webp", jpg: "image/jpeg", png: "image/png" };

function encode(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        // Browsers may silently fall back to PNG for unsupported codecs.
        if (blob?.type === type) resolve(blob);
        else reject(new Error("このブラウザでは指定形式に変換できません。"));
      },
      type,
      quality,
    );
  });
}

/** Convert one still image locally. targetBytes is a soft ceiling; use 0 to disable. */
export async function optimizeImage(input, options = {}) {
  const { format, maxEdge, quality, targetBytes } = { ...defaults, ...options };
  if (
    !Object.hasOwn(types, format) ||
    !Number.isInteger(maxEdge) ||
    maxEdge < 1 ||
    maxEdge > 8192 ||
    !Number.isFinite(quality) ||
    quality < 0 ||
    quality > 1 ||
    !Number.isSafeInteger(targetBytes) ||
    targetBytes < 0
  ) {
    throw new RangeError("画像変換の設定値が不正です。");
  }
  if (
    !(input instanceof Blob) ||
    (input.type && !/^image\/(png|jpeg|webp|avif|gif|bmp)$/i.test(input.type))
  ) {
    throw new TypeError("対応していないファイル形式です。");
  }
  let source;
  try {
    source = await createImageBitmap(input, { imageOrientation: "from-image" });
  } catch {
    throw new Error(
      "画像を読み込めません。形式とファイルの破損をご確認ください。",
    );
  }
  const canvas = document.createElement("canvas");
  try {
    const { width, height } = source;
    const edge = Math.max(width, height);
    const limit = Math.min(edge, maxEdge);
    const type = types[format];
    const adaptive = targetBytes > 0 && format !== "png";
    const attempts = [[limit, quality]];
    if (adaptive) {
      const lower = Math.max(quality - 0.12, Math.min(quality, 0.65));
      if (lower < quality) attempts.push([limit, lower]);
      if (limit > 1280) attempts.push([1280, lower]);
    }
    let best, drawnSize;
    for (const [size, q] of attempts) {
      if (size !== drawnSize) {
        drawnSize = size;
        canvas.width = Math.max(1, Math.round((width * size) / edge));
        canvas.height = Math.max(1, Math.round((height * size) / edge));
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("画像処理に必要なメモリが不足しています。");
        ctx.imageSmoothingQuality = "high";
        if (format === "jpg") {
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      }
      const blob = await encode(canvas, type, q);
      if (!best || blob.size < best.blob.size) {
        best = {
          blob,
          width: canvas.width,
          height: canvas.height,
          quality: format === "png" ? null : q,
        };
      }
      if (best.blob.size <= targetBytes) break;
    }
    const stem = input.name?.replace(/\.[^.]+$/, "") || "image";
    return {
      ...best,
      name: stem + "." + format,
      originalWidth: width,
      originalHeight: height,
      originalBytes: input.size,
    };
  } finally {
    source.close();
    canvas.width = canvas.height = 0;
  }
}
