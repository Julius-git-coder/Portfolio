const maxImageUploadBytes = 4 * 1024 * 1024;
const maxImageDimension = 4000;
const supportedImageTypes = ["image/jpeg", "image/png", "image/webp"];

export async function prepareImageForUpload(file) {
  if (!supportedImageTypes.includes(file.type)) {
    throw new Error("Choose a JPEG, PNG, or WebP image.");
  }

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This image could not be read. Choose a valid JPEG, PNG, or WebP file.");
  }

  if (
    file.size <= maxImageUploadBytes
    && bitmap.width <= maxImageDimension
    && bitmap.height <= maxImageDimension
  ) {
    bitmap.close();
    return file;
  }

  let canvas;
  try {
    canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image optimization is unavailable in this browser.");

    let scale = Math.min(
      1,
      maxImageDimension / bitmap.width,
      maxImageDimension / bitmap.height,
    );
    for (let attempt = 0; attempt < 6; attempt += 1) {
      canvas.width = Math.max(1, Math.floor(bitmap.width * scale));
      canvas.height = Math.max(1, Math.floor(bitmap.height * scale));
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      for (const quality of [0.9, 0.8, 0.7, 0.6]) {
        const blob = await new Promise((resolve) => {
          canvas.toBlob(resolve, "image/webp", quality);
        });
        if (!blob || blob.type !== "image/webp") {
          throw new Error("Automatic image optimization is unavailable in this browser.");
        }
        if (blob.size <= maxImageUploadBytes) {
          const baseName = file.name.replace(/\.[^.]*$/, "") || "portfolio-image";
          return new File([blob], `${baseName}.webp`, {
            type: "image/webp",
            lastModified: file.lastModified,
          });
        }
      }

      scale *= 0.85;
    }
  } finally {
    bitmap.close();
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  throw new Error("This image is too large to optimize. Choose a smaller image and try again.");
}
