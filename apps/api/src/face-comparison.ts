import {
  CompareFacesCommand,
  DetectFacesCommand,
  RekognitionClient,
} from "@aws-sdk/client-rekognition";

/** Compare two images on the server; the caller must obtain informed consent. */
export async function compareProfileFaces(
  profilePhoto: Buffer,
  selfie: Buffer,
  region: string,
): Promise<number | null> {
  const client = new RekognitionClient({ region });
  try {
    for (const image of [profilePhoto, selfie]) {
      const detection = await client.send(
        new DetectFacesCommand({ Image: { Bytes: image } }),
      );
      if (detection.FaceDetails?.length !== 1) return null;
    }
    const result = await client.send(
      new CompareFacesCommand({
        SourceImage: { Bytes: profilePhoto },
        TargetImage: { Bytes: selfie },
        SimilarityThreshold: 0,
      }),
    );
    const matches = result.FaceMatches ?? [];
    // A group photo must never result in a match against an unintended person.
    if (matches.length !== 1 || (result.UnmatchedFaces?.length ?? 0) > 0)
      return null;
    const similarity = matches[0]?.Similarity;
    return typeof similarity === "number" && Number.isFinite(similarity)
      ? similarity
      : null;
  } finally {
    client.destroy();
  }
}
