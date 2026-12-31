import Link from "next/link";
import { ChevronLeft, Cloud, CloudOff, ExternalLink, Folder, FolderHeart, HardDrive, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { getCloudServices } from "@/lib/cloud/oauth";
import { CloudFiles } from "./cloud-files";

export const DOCUMENT_FOLDERS = ["local", "google-drive", "onedrive"] as const;
export type DocumentFolder = (typeof DOCUMENT_FOLDERS)[number];
export const GALLERY_FOLDERS = ["memories", "terabox"] as const;
export type GalleryFolder = (typeof GALLERY_FOLDERS)[number];

const CLOUDS = {
  "google-drive": { name: "Google Drive", provider: "google", service: "drive" },
  onedrive: { name: "OneDrive", provider: "microsoft", service: "onedrive" },
} as const;
type CloudFolder = keyof typeof CLOUDS;

const RESULTS: Record<string, string> = {
  denied: "The connection was canceled or the permission wasn't granted.",
  error: "Couldn't finish the connection. Try again.",
};

function FolderGrid({ items }: { items: { href: string; icon: LucideIcon; name: string; detail: string }[] }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {items.map(({ href, icon: Icon, name, detail }) => (
        <li key={href}>
          <Link href={href} className="flex items-center gap-3 rounded-md border border-border p-3 hover:bg-surface/60">
            <Icon className="size-5 shrink-0 text-muted" aria-hidden />
            <span className="min-w-0">
              <span className="block text-sm font-medium">{name}</span>
              <span className="block text-[11px] text-muted">{detail}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function BackTo({ href, label }: { href: string; label: string }) {
  return <Link href={href} className="mb-3 inline-flex items-center gap-1 text-xs text-muted hover:text-foreground"><ChevronLeft className="size-3.5" aria-hidden /> {label}</Link>;
}

export async function DocumentFolders() {
  const [google, microsoft] = await Promise.all([getCloudServices("google"), getCloudServices("microsoft")]);
  const status = (s: typeof google, service: "drive" | "onedrive") => (s.services.includes(service) ? "Connected on this device" : "Not connected");
  return (
    <FolderGrid items={[
      { href: "/archive?tab=documents&folder=local", icon: Folder, name: "Local Documents", detail: "Your documents in LIFE OS" },
      { href: "/archive?tab=documents&folder=google-drive", icon: HardDrive, name: "Google Drive", detail: status(google, "drive") },
      { href: "/archive?tab=documents&folder=onedrive", icon: Cloud, name: "OneDrive", detail: status(microsoft, "onedrive") },
    ]} />
  );
}

export function GalleryFolders({ photos }: { photos: number }) {
  return (
    <FolderGrid items={[
      { href: "/archive?tab=gallery&folder=memories", icon: FolderHeart, name: "Life Memories", detail: `${photos} ${photos === 1 ? "photo" : "photos"}` },
      { href: "/archive?tab=gallery&folder=terabox", icon: Cloud, name: "TeraBox", detail: "Not available yet" },
    ]} />
  );
}

export async function CloudFolderView({ folder, result }: { folder: CloudFolder; result?: string }) {
  const { name, provider, service } = CLOUDS[folder];
  const { configured, services } = await getCloudServices(provider);
  const here = `/archive?tab=documents&folder=${folder}`;
  const connectHref = `/api/cloud/${provider}/connect?${new URLSearchParams({ service, returnTo: here })}`;

  if (!configured)
    return <EmptyState icon={CloudOff} title={`${name} isn't set up yet`} description="Whoever runs this LIFE OS turns it on once, with the steps in the README (“Nubes externas”). After that, each person connects their own account with a button." />;
  if (!services.includes(service))
    return (
      <EmptyState icon={Cloud} title={`Connect ${name}`}
        description="View-only access. Your files stay in your cloud: LIFE OS reads the list when you open this folder and saves nothing in its database. The permission is kept encrypted in this browser, so connect each device once."
        action={
          <div className="space-y-2">
            {result && RESULTS[result] && <p role="alert" className="text-sm text-danger">{RESULTS[result]}</p>}
            {/* Enlace normal: es una ruta que redirige fuera de la app y no debe precargarse. */}
            <Button asChild size="sm"><a href={connectHref}>Connect {name}</a></Button>
          </div>
        } />
    );
  return (
    <div className="space-y-4">
      <CloudFiles provider={provider} name={name} connectHref={connectHref} />
      <form method="post" action={`/api/cloud/${provider}/disconnect`} className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <input type="hidden" name="service" value={service} />
        <input type="hidden" name="returnTo" value={here} />
        <p className="text-[11px] text-muted">Read live from {name}. Nothing is saved in the LIFE OS database.</p>
        <Button size="sm" variant="ghost">Disconnect this device</Button>
      </form>
    </div>
  );
}

export function TeraBoxView() {
  return (
    <EmptyState icon={CloudOff} title="TeraBox can't be connected yet"
      description="TeraBox only gives apps access to an account after approving a request for its Open Platform. Until LIFE OS has those keys, your photos can only be seen in TeraBox."
      action={<Button asChild size="sm" variant="secondary"><a href="https://www.terabox.com" target="_blank" rel="noopener noreferrer">Open TeraBox <ExternalLink /></a></Button>} />
  );
}
