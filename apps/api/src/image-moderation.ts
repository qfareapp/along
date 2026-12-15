import { DetectModerationLabelsCommand, RekognitionClient } from "@aws-sdk/client-rekognition";
import sharp from "sharp";
import { config } from "./config.js";

const reject = (status: number, message: string) => Object.assign(new Error(message), { status });

/** Checks profile and social images before storage when moderation is enabled. */
export async function moderateImage(original: Buffer, jpeg: Buffer): Promise<void> {
  if (!config.IMAGE_MODERATION_ENABLED) return;
  try {
    const metadata = await sharp(original, { animated: true, limitInputPixels: 40000000 }).metadata();
    if ((metadata.pages ?? 1) > 1) throw reject(400, "Animated images are not supported. Choose a still photo.");
  } catch (error) {
    if ((error as { status?: number }).status === 400) throw error;
    throw reject(400, "This photo could not be checked. Choose a different image.");
  }
  const client = new RekognitionClient({ region: config.IMAGE_MODERATION_REGION });
  let labels;
  try {
    const result = await client.send(new DetectModerationLabelsCommand({ Image: { Bytes: jpeg }, MinConfidence: 50 }));
    if (!Array.isArray(result.ModerationLabels)) throw new Error("Missing moderation result");
    labels = result.ModerationLabels;
  } catch {
    throw reject(503, "Photo safety checks are unavailable. Please try again later.");
  } finally {
    client.destroy();
  }
  if (labels.some((label) => (label.Confidence ?? 0) >= 50 &&
    (label.Name === "Explicit" || label.Name === "Explicit Nudity" || label.Name === "Non-Explicit Nudity" || label.ParentName === "Explicit" || label.ParentName === "Non-Explicit Nudity")))
    throw reject(400, "This photo could not be accepted because it may contain nudity or sexual content. Please choose another photo.");
}
