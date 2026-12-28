export function commuteSchedule(days: string[], departure: string, returning: string, repeat: boolean, now = new Date()) {
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const occurrences: { start: Date; end: Date }[] = [];
  for (let offset = 0; offset <= 7; offset++) {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() + offset);
    if (!days.includes(names[start.getDay()])) continue;
    const [hour, minute] = departure.split(":").map(Number);
    start.setHours(hour, minute, 0, 0);
    if (start <= now) continue;
    const end = new Date(start);
    const [returnHour, returnMinute] = returning.split(":").map(Number);
    end.setHours(returnHour, returnMinute, 0, 0);
    if (end <= start) end.setDate(end.getDate() + 1);
    occurrences.push({ start, end });
  }
  const first = occurrences[0];
  if (!first) throw new Error("Choose at least one working day and valid commute times.");
  // Without weekly repetition, each selected weekday applies once in the coming week.
  const last = occurrences.filter(item => item.start.getTime() < first.start.getTime() + 7 * 86400000).at(-1)!;
  return { startsAt: first.start, endsAt: repeat ? undefined : last.end };
}
