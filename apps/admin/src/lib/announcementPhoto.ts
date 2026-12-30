/** Prepare announcement photos locally to keep multi-photo requests small. */
const MAX_IMAGE_BYTES = 400 * 1024;
const MAX_INPUT_BYTES = 25 * 1024 * 1024;
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`Could not open ${file.name}. Choose a JPEG, PNG or WebP image.`)); };
    image.src = url;
  });
}
function jpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(
    (blob) => blob && blob.size ? resolve(blob) : reject(new Error("Could not prepare the photo. Please choose another image.")),
    "image/jpeg", quality,
  ));
}
export async function prepareAnnouncementPhoto(file: File): Promise<File> {
  if (!allowedTypes.has(file.type)) throw new Error(`Choose JPEG, PNG or WebP for ${file.name}.`);
  if (file.size > MAX_INPUT_BYTES) throw new Error(`${file.name} is larger than 25 MB. Please choose a smaller photo.`);
  const image = await loadImage(file);
  if (!image.naturalWidth || !image.naturalHeight) throw new Error(`Could not read ${file.name}. Please choose another photo.`);
  let edge = 1600;
  while (edge >= 500) {
    const scale = Math.min(1, edge / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not prepare photos on this device. Please try another browser.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.68, 0.54, 0.4]) {
      const blob = await jpeg(canvas, quality);
      if (blob.size <= MAX_IMAGE_BYTES) return new File([blob], "announcement.jpg", { type: "image/jpeg" });
    }
    edge = Math.floor(edge * 0.75);
  }
  throw new Error(`${file.name} could not be reduced enough. Please choose a smaller photo.`);
}
