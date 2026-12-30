"use client";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { prepareAnnouncementPhoto } from "@/lib/announcementPhoto";
import { Button } from "./ui/button";
import { Empty, ErrorState, Loading } from "./common";
type Announcement = {
  id: string;
  type: "text" | "photo";
  text: string;
  caption: string;
  theme: string;
  photos: number;
  publishedAt: string;
  expiresAt: string;
  live: boolean;
  cta: { label: string; target: string } | null;
  views: number;
  reactions: number;
};
const destinations: [string, string][] = [
  ["campus_connect", "Campus Connect"],
  ["campus_ambassador", "Become a campus ambassador (opens the form)"],
  ["communities", "Communities"],
  ["discover", "Discover"],
  ["plans", "Plans"],
  ["chat", "Chat"],
  ["social", "Social"],
  ["experiences", "Experiences"],
  ["airport", "Airport Mode"],
  ["play", "Along Play"],
  ["verify", "Get verified"],
  ["profile", "Profile"],
];
const defaultLabels: Record<string, string> = {
  campus_connect: "Explore Campus Connect",
  campus_ambassador: "Become an ambassador",
  communities: "Browse communities",
  discover: "Start discovering",
  plans: "See plans",
  chat: "Open chat",
  social: "Open Social",
  experiences: "See experiences",
  airport: "Try Airport Mode",
  play: "Play now",
  verify: "Get verified",
  profile: "Open your profile",
};
const themes: Record<string, { label: string; bg: string; fg: string }> = {
  teal: { label: "Teal", bg: "linear-gradient(135deg,#1F6A6F,#093E43)", fg: "#FFF8F2" },
  coral: { label: "Coral", bg: "linear-gradient(135deg,#FF8B70,#FA6752)", fg: "#FFFFFF" },
  peach: { label: "Peach", bg: "linear-gradient(135deg,#FFE9DC,#F4C9A8)", fg: "#27343B" },
  night: { label: "Night", bg: "linear-gradient(135deg,#27343B,#10181C)", fg: "#FFF8F2" },
};
export function Announcements() {
  const client = useQueryClient();
  const list = useQuery({
    queryKey: ["announcements"],
    queryFn: () => api<Announcement[]>("/social/announcements"),
  });
  const [text, setText] = useState(""),
    [caption, setCaption] = useState(""),
    [theme, setTheme] = useState("teal"),
    [days, setDays] = useState("1"),
    [ctaTarget, setCtaTarget] = useState(""),
    [notify, setNotify] = useState(false),
    [ctaLabel, setCtaLabel] = useState(""),
    [files, setFiles] = useState<File[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [done, setDone] = useState("");
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);
  const look = themes[theme];
  async function publish(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setDone("");
    try {
      const form = new FormData();
      form.set("text", text);
      form.set("caption", caption);
      form.set("theme", theme);
      form.set("days", days);
      form.set("notify", notify ? "true" : "false");
      if (ctaTarget) {
        form.set("ctaTarget", ctaTarget);
        form.set("ctaLabel", ctaLabel.trim());
      }
      // Sequential processing limits memory use for large photos. The server still validates every upload.
      for (const file of files) form.append("photo", await prepareAnnouncementPhoto(file));
      await api("/social/announcements", { method: "POST", body: form });
      setText("");
      setCaption("");
      setFiles([]);
      setDone(
        notify
          ? "Published. Notifications are being sent to members."
          : "Published. Members will see it at the front of the Social tray.",
      );
      setNotify(false);
      await client.invalidateQueries({ queryKey: ["announcements"] });
    } catch (err) {
      const uncertain = (err instanceof ApiError && [502, 503, 504].includes(err.status)) || err instanceof TypeError;
      setError((err instanceof Error ? err.message : "Could not publish.") +
        (uncertain ? " Check Recent announcements before trying again; the request may have completed." : ""));
      if (uncertain) void client.invalidateQueries({ queryKey: ["announcements"] });
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string) {
    if (!window.confirm("Remove this announcement for every member?")) return;
    setError("");
    try {
      await api(`/social/announcements/${id}/remove`, { method: "POST", body: "{}" });
      await client.invalidateQueries({ queryKey: ["announcements"] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove.");
    }
  }
  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow">SOCIAL</p>
        <h1 className="text-3xl font-bold text-primary">Announcements</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Post as the official <strong>Along</strong> account. Announcements appear in every
          member&apos;s Social tray and feed, regardless of matches. Members can react but not
          reply.
        </p>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <form onSubmit={(e) => void publish(e)} className="panel space-y-4 p-6">
          <label className="block text-sm font-semibold">
            Announcement
            <textarea
              value={text}
              maxLength={600}
              onChange={(e) => setText(e.target.value)}
              placeholder="What do you want to tell everyone?"
              className="mt-2 min-h-32 w-full rounded-lg border p-3 font-normal"
            />
            <span className="text-xs font-normal text-muted-foreground">{text.length}/600</span>
          </label>
          <label className="block text-sm font-semibold">
            Photos (optional, up to 6)
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 6))}
              className="mt-2 block w-full text-sm font-normal"
            />
          </label>
          {files.length > 0 && (
            <label className="block text-sm font-semibold">
              Caption (optional)
              <input
                value={caption}
                maxLength={500}
                onChange={(e) => setCaption(e.target.value)}
                className="mt-2 h-10 w-full rounded-lg border px-3 font-normal"
              />
            </label>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold">
              Background (text posts)
              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value)}
                className="mt-2 h-10 w-full rounded-lg border bg-white px-3 font-normal"
              >
                {Object.entries(themes).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              Stays visible for
              <select
                value={days}
                onChange={(e) => setDays(e.target.value)}
                className="mt-2 h-10 w-full rounded-lg border bg-white px-3 font-normal"
              >
                {[1, 2, 3, 7, 14, 30].map((d) => (
                  <option key={d} value={d}>{d === 1 ? "24 hours" : `${d} days`}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="space-y-3 rounded-xl border p-4">
            <label className="block text-sm font-semibold">
              Call-to-action button (optional)
              <select
                value={ctaTarget}
                onChange={(e) => {
                  setCtaTarget(e.target.value);
                  setCtaLabel(defaultLabels[e.target.value] ?? "");
                }}
                className="mt-2 h-10 w-full rounded-lg border bg-white px-3 font-normal"
              >
                <option value="">No button</option>
                {destinations.map(([k, label]) => (
                  <option key={k} value={k}>Opens: {label}</option>
                ))}
              </select>
            </label>
            {ctaTarget && (
              <label className="block text-sm font-semibold">
                Button text
                <input
                  value={ctaLabel}
                  maxLength={30}
                  onChange={(e) => setCtaLabel(e.target.value)}
                  className="mt-2 h-10 w-full rounded-lg border px-3 font-normal"
                />
              </label>
            )}
          </div>
          <label className="flex items-start gap-3 rounded-xl border p-4 text-sm">
            <input
              type="checkbox"
              checked={notify}
              onChange={(e) => setNotify(e.target.checked)}
              className="mt-1 size-4"
            />
            <span>
              <strong>Notify everyone</strong>
              <span className="block text-muted-foreground">
                Sends one push notification and an in-app notification to every active member
                (except those who turned Social notifications off). Cannot be undone, so
                check the preview first.
              </span>
            </span>
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {done && <p role="status" className="text-sm text-green-700">{done}</p>}
          <Button type="submit" disabled={busy || (!text.trim() && !files.length) || (!!ctaTarget && ctaLabel.trim().length < 2)}>
            {busy ? "Publishing…" : "Publish announcement"}
          </Button>
        </form>
        <div className="space-y-2">
          <p className="text-sm font-semibold">Preview</p>
          <div
            className="flex min-h-72 flex-col justify-between overflow-hidden rounded-3xl p-5 shadow"
            style={{ background: previews[0] ? "#10181C" : look.bg, color: look.fg }}
          >
            <div className="flex items-center gap-2 text-sm font-bold">
              <span className="flex size-8 items-center justify-center rounded-full bg-white/90 text-primary">A</span>
              Along <span className="rounded-full bg-white/20 px-2 text-[10px]">OFFICIAL</span>
            </div>
            {previews[0] && (
              // eslint-disable-next-line @next/next/no-img-element -- Local preview of a selected file.
              <img alt="" src={previews[0]} className="my-3 max-h-56 w-full rounded-xl object-cover" />
            )}
            <p className="whitespace-pre-wrap text-lg font-semibold leading-snug">
              {previews[0] ? caption : text || "Your announcement appears here."}
            </p>
            {ctaTarget && ctaLabel.trim() && (
              <span className="mt-4 rounded-xl bg-white px-4 py-2 text-center text-sm font-bold text-primary">
                {ctaLabel} →
              </span>
            )}
          </div>
        </div>
      </div>
      <h2 className="text-xl font-semibold">Recent announcements</h2>
      {list.isPending ? (
        <Loading />
      ) : list.error ? (
        <ErrorState message={list.error.message} retry={() => void list.refetch()} />
      ) : (
        <div className="panel divide-y">
          {!list.data.length && <Empty>No announcements yet.</Empty>}
          {list.data.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
              <div className="flex min-w-0 gap-4">
                {a.photos > 0 && (
                  // eslint-disable-next-line @next/next/no-img-element -- Authenticated admin proxy image.
                  <img
                    alt=""
                    src={`/api/admin/social/announcements/${a.id}/media/0`}
                    className="size-16 shrink-0 rounded-lg object-cover"
                  />
                )}
                <div className="min-w-0">
                  <p className="line-clamp-2 whitespace-pre-wrap font-medium">
                    {a.text || a.caption || `${a.photos} photo${a.photos === 1 ? "" : "s"}`}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {a.live ? "Live" : "Expired"}{a.cta ? ` · Button: ${a.cta.label}` : ""} · {new Date(a.publishedAt).toLocaleString()} →{" "}
                    {new Date(a.expiresAt).toLocaleString()} · {a.views} views · {a.reactions} reactions
                  </p>
                </div>
              </div>
              {a.live && (
                <Button variant="outline" onClick={() => void remove(a.id)}>
                  Remove
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
