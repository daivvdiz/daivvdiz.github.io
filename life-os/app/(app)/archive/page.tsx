import type { Metadata } from "next";
import { AlertTriangle } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { TabNav } from "@/components/tab-nav";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ArchiveView, type ArchiveTab } from "@/components/archive/archive-view";
import { LifeRadar } from "@/components/overview/life-radar";
import { Documents } from "@/components/archive/documents";
import { BackTo, CloudFolderView, DOCUMENT_FOLDERS, DocumentFolders, GALLERY_FOLDERS, GalleryFolders, TeraBoxView } from "@/components/archive/sources";
import { getUser } from "@/lib/supabase/server";
import { getPrefs } from "@/lib/profile/get";
import { getArchiveData } from "@/lib/archive/queries";
import { DIMENSIONS } from "@/lib/types";
import { formatDay, todayISO } from "@/lib/format";

export const metadata: Metadata = { title: "Life archive" };
export const dynamic = "force-dynamic";

const TABS = [
  { key: "timeline", label: "Timeline" },
  { key: "gallery", label: "Gallery" },
  { key: "categories", label: "Categories" },
  { key: "chapters", label: "Chapters" },
  { key: "onthisday", label: "On this day" },
  { key: "documents", label: "Documents" },
  { key: "radar", label: "Life balance" },
] as const;
type Tab = (typeof TABS)[number]["key"];

export default async function ArchivePage({ searchParams }: { searchParams: Promise<{ tab?: string; category?: string; folder?: string; cloud?: string }> }) {
  const sp = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as Tab) : "timeline";
  const docFolder = tab === "documents" ? DOCUMENT_FOLDERS.find((f) => f === sp.folder) : undefined;
  const galleryFolder = tab === "gallery" ? GALLERY_FOLDERS.find((f) => f === sp.folder) : undefined;
  const { supabase, user } = await getUser();
  const prefs = await getPrefs(supabase, user!.id);
  const today = todayISO(prefs.timeZone);
  const d = await getArchiveData(supabase, prefs.timeZone);
  const href = (t: Tab) => (t === "timeline" ? "/archive" : `/archive?tab=${t}`);
  const md = today.slice(5);
  const onThisDay = d.memories.filter((m) => m.occurred_on.slice(5) === md && m.occurred_on < today).length
    + d.dailyMemories.filter((x) => x.date.slice(5) === md && x.date < today).length;
  const photos = d.memories.reduce((a, m) => a + m.files.filter((f) => f.mime?.startsWith("image/") && f.url).length, 0);

  return (
    <>
      <PageHeader title="Life archive" description="Your memories, people, life stages and important moments, in one place." />

      <TabNav label="Archive sections" active={tab} items={TABS.map((t) => ({ key: t.key, label: t.label, href: href(t.key), count: t.key === "onthisday" ? onThisDay : 0 }))} />

      {d.error && (
        <Card className="mb-5 flex items-center gap-2 border-danger/40 px-4 py-3 text-sm">
          <AlertTriangle className="size-4 text-danger" aria-hidden /> Couldn't load your memories. Try reloading the page.
        </Card>
      )}

      {tab === "documents" ? (
        <Card>
          <CardContent className="pt-5">
            {docFolder && <BackTo href={href("documents")} label="Documents" />}
            {!docFolder ? <DocumentFolders /> : docFolder === "local" ? <Documents userId={user!.id} /> : <CloudFolderView key={docFolder} folder={docFolder} result={sp.cloud} />}
          </CardContent>
        </Card>
      ) : tab === "gallery" && galleryFolder !== "memories" ? (
        <Card>
          <CardContent className="pt-5">
            {galleryFolder ? <><BackTo href={href("gallery")} label="Gallery" /><TeraBoxView /></> : <GalleryFolders photos={photos} />}
          </CardContent>
        </Card>
      ) : tab === "radar" ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <LifeRadar assessments={d.assessments} today={today} />
          <Card>
            <CardHeader><div><CardTitle>History</CardTitle><CardDescription>All your self-assessments, from 1 to 10. No overall score.</CardDescription></div></CardHeader>
            <CardContent>
              {!d.assessments.length ? (
                <p className="text-sm text-muted">You don't have any self-assessments yet.</p>
              ) : (
                <div className="max-h-[26rem] overflow-auto rounded-md border border-border">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-surface text-muted">
                      <tr>
                        <th scope="col" className="px-2 py-2 text-left font-medium">Date</th>
                        {DIMENSIONS.map((x) => <th key={x.key} scope="col" className="px-2 py-2 text-right font-medium">{x.label}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {d.assessments.map((a) => (
                        <tr key={a.id} className="border-t border-border">
                          <th scope="row" className="whitespace-nowrap px-2 py-1.5 text-left font-normal">{formatDay(a.assessed_on, "MMM d, yy")}</th>
                          {DIMENSIONS.map((x) => <td key={x.key} className="px-2 py-1.5 text-right tabular-nums">{a[x.key]}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card>
          <CardContent className="pt-5">
            {tab === "gallery" && <BackTo href={href("gallery")} label="Gallery" />}
            <ArchiveView key={`${tab}-${sp.category ?? ""}`} tab={tab as ArchiveTab} memories={d.memories} dailyMemories={d.dailyMemories}
              options={d.options} today={today} userId={user!.id} initialCategory={sp.category} />
          </CardContent>
        </Card>
      )}
    </>
  );
}
