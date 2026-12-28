import React, { useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Text, View } from "react-native";
import { colors } from "../theme";

const MIN = 18;
const MAX = 60;
const SIZE = 28;

type Props = { min: number; max: number; onMinChange: (value: number) => void; onMaxChange: (value: number) => void };

export default function AgeRangeSlider(props: Props) {
  const [width, setWidth] = useState(0);
  const latest = useRef({ ...props, width });
  useEffect(() => { latest.current = { ...props, width }; }, [props, width]);
  const active = useRef<"min" | "max">("min");
  const startValue = useRef(MIN);
  const position = (value: number) => ((value - MIN) / (MAX - MIN)) * Math.max(0, width - SIZE);
  const trackOrigin = useRef(0);
  // These refs are read only by touch callbacks, after render.
  // eslint-disable-next-line react-hooks/refs, react-hooks/preserve-manual-memoization
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: event => {
      const { width: trackWidth, min, max } = latest.current;
      const x = Math.max(0, Math.min(trackWidth - SIZE, event.nativeEvent.pageX - trackOrigin.current - SIZE / 2));
      const low = ((min - MIN) / (MAX - MIN)) * (trackWidth - SIZE);
      const high = ((max - MIN) / (MAX - MIN)) * (trackWidth - SIZE);
      active.current = low === high ? (x < low ? "min" : "max") : Math.abs(x - low) <= Math.abs(x - high) ? "min" : "max";
      startValue.current = active.current === "min" ? min : max;
    },
    onPanResponderMove: (_event, gesture) => {
      const { width: trackWidth, min, max, onMinChange, onMaxChange } = latest.current;
      if (trackWidth <= SIZE) return;
      const value = Math.max(MIN, Math.min(MAX, Math.round(startValue.current + (gesture.dx / (trackWidth - SIZE)) * (MAX - MIN))));
      if (active.current === "min") onMinChange(Math.min(value, max));
      else onMaxChange(Math.max(value, min));
    },
  }), []);
  const container = useRef<React.ElementRef<typeof View>>(null);
  const adjust = (handle: "min" | "max", change: number) => {
    if (handle === "min") props.onMinChange(Math.max(MIN, Math.min(props.max, props.min + change)));
    else props.onMaxChange(Math.min(MAX, Math.max(props.min, props.max + change)));
  };
  return <View>
    <View ref={container} onLayout={e => { setWidth(e.nativeEvent.layout.width); container.current?.measure((_x, _y, _w, _h, pageX) => { trackOrigin.current = pageX; }); }} onTouchStart={() => container.current?.measure((_x, _y, _w, _h, pageX) => { trackOrigin.current = pageX; })} style={{ height: 52, justifyContent: "center" }} {...responder.panHandlers}>
      <View style={{ height: 4, backgroundColor: colors.line, marginHorizontal: SIZE / 2, borderRadius: 2 }} />
      <View pointerEvents="none" style={{ position: "absolute", left: position(props.min) + SIZE / 2, width: Math.max(0, position(props.max) - position(props.min)), height: 4, backgroundColor: colors.teal }} />
      {(["min", "max"] as const).map(handle => <View key={handle} accessible accessibilityRole="adjustable" accessibilityLabel={handle === "min" ? "Minimum age" : "Maximum age"} accessibilityValue={{ min: handle === "min" ? MIN : props.min, max: handle === "min" ? props.max : MAX, now: props[handle] }} accessibilityActions={[{ name: "increment" }, { name: "decrement" }]} onAccessibilityAction={event => adjust(handle, event.nativeEvent.actionName === "increment" ? 1 : -1)} style={{ position: "absolute", left: position(props[handle]), width: SIZE, height: SIZE, borderRadius: SIZE / 2, backgroundColor: colors.coralBright, borderWidth: 2, borderColor: colors.white }} />)}
    </View>
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={{ color: colors.muted }}>18</Text><Text style={{ color: colors.muted }}>60</Text></View>
  </View>;
}
