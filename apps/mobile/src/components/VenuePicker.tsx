import React, { useEffect, useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { api } from "../services/api";
import { useDebounced } from "../services/plans";
import { Field, text } from "./ui";
import { colors } from "../theme";

type Suggestion = { id: string; description: string };
const newSession = () => `along_${Date.now()}_${Math.random().toString(36).slice(2)}`;
export function GoogleMapsAttribution() {
  return <Image source={require("../../assets/google-maps-attribution.png")} accessibilityLabel="Google Maps" resizeMode="contain" style={{ width: 98, height: 18, marginTop: 10, marginBottom: 5, marginHorizontal: 10 }} />;
}
export default function VenuePicker({ placeId, name, onSelect, label = "Venue (required)", placeholder = "Search for a venue", helper = "The selected venue is visible to everyone who can view this plan." }: { placeId?: string; name: string; onSelect: (placeId: string | undefined, name: string) => void; label?: string; placeholder?: string; helper?: string }) {
  const [value, setValue] = useState(name);
  const [selected, setSelected] = useState(!!placeId);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState(newSession);
  const debounced = useDebounced(value);
  useEffect(() => {
    let active = true;
    if (selected || debounced.length < 3 || value.trim() !== debounced) return;
    void api<Suggestion[]>(`/activities/venues/autocomplete?q=${encodeURIComponent(debounced)}&session=${encodeURIComponent(session)}`)
      .then(items => { if (active) setSuggestions(items); })
      .catch((e: Error) => { if (active) { setSuggestions([]); setError(e.message); } });
    return () => { active = false; };
  }, [debounced, selected, session, value]);
  async function select(item: Suggestion) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const place = await api<{ id: string; name: string }>("/activities/venues/confirm", { method: "POST", body: JSON.stringify({ placeId: item.id, session }) });
      setSelected(true); setValue(place.name); setSuggestions([]); onSelect(place.id, place.name);
      setSession(newSession());
    } catch (e) { setError(e instanceof Error ? e.message : "Could not confirm this venue."); }
    finally { setBusy(false); }
  }
  return <View style={{ gap: 6, marginBottom: 16 }}>
    <Field label={label} placeholder={placeholder} value={value} maxLength={100} onChangeText={v => { setValue(v); setError(""); setSuggestions([]); setSelected(false); onSelect(undefined, v); }} />
    <Text style={text.muted}>{helper}</Text>
    {selected && <GoogleMapsAttribution />}
    {!!suggestions.length && <View style={{ backgroundColor: "#fff", borderRadius: 12, padding: 4 }}>{suggestions.map(item => <Pressable key={item.id} disabled={busy} accessibilityRole="button" onPress={() => void select(item)} style={{ padding: 12 }}><Text style={{ color: colors.charcoal }}>{item.description}</Text></Pressable>)}<GoogleMapsAttribution /></View>}
    {!!error && <Text accessibilityRole="alert" style={{ color: "#BA4034" }}>{error}</Text>}
  </View>;
}
