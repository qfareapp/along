import React from "react";
import { Ionicons } from "@expo/vector-icons";

/** Photo matching confirms two photos are similar; it does not establish identity. */
export function VerificationBadge({ identityVerified, photoMatched, size = 22, color = "#5EC2FF" }: {
  identityVerified?: boolean;
  photoMatched?: boolean;
  size?: number;
  color?: string;
}) {
  if (!identityVerified && !photoMatched) return null;
  return (
    <Ionicons
      name="checkmark-circle"
      size={size}
      color={color}
      accessible
      accessibilityLabel={identityVerified ? "Identity verified" : "Photo matched; identity and liveness not verified"}
    />
  );
}
