import { Button } from "@/components/ui/button";

type Service = "calendar" | "gmail";

export const connectHref = (service: Service, returnTo: string) =>
  `/api/cloud/google/connect?${new URLSearchParams({ service, returnTo, ...(service === "calendar" ? { write: "1" } : {}) })}`;

const ITEMS: { service: Service; name: string; detail: string }[] = [
  { service: "calendar", name: "Google Calendar", detail: "Shows your Google events in Calendar, and copies what you create, edit or delete here to Google." },
  { service: "gmail", name: "Gmail", detail: "Read-only access for upcoming features. No email is read or stored yet." },
];

/** Conexión de Google Calendar y Gmail en este dispositivo. */
export function GoogleServices({ configured, connected, gmailAddress }: { configured: boolean; connected: string[]; gmailAddress: string | null }) {
  return (
    <div className="space-y-4">
      {!configured && <p className="text-sm text-muted">The Google connection isn&apos;t set up yet. Follow the Google steps in the LIFE OS README.</p>}
      {ITEMS.map(({ service, name, detail }) => {
        const on = connected.includes(service);
        return (
          <div key={service} className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1 basis-60">
              <p className="text-sm font-medium">{name}{on && <span className="ml-2 text-xs font-normal text-success">Connected</span>}</p>
              <p className="text-xs text-muted">{detail}</p>
              {on && service === "gmail" && (gmailAddress
                ? <p className="break-words text-xs text-muted">{gmailAddress}</p>
                : <p role="alert" className="text-xs text-danger">Gmail isn&apos;t responding. Try connecting it again.</p>)}
            </div>
            <div className="flex gap-2">
              {on && (
                <form action="/api/cloud/google/disconnect" method="post">
                  <input type="hidden" name="service" value={service} />
                  <input type="hidden" name="returnTo" value="/settings" />
                  <Button type="submit" variant="secondary" size="sm">Disconnect</Button>
                </form>
              )}
              {/* Enlace normal, no Link: Next no debe precargar esta ruta. */}
              {configured && (!on || (service === "gmail" && !gmailAddress)) && (
                <Button asChild size="sm"><a href={connectHref(service, "/settings")}>{on ? "Reconnect" : "Connect"}</a></Button>
              )}
            </div>
          </div>
        );
      })}
      <p className="text-xs text-muted">The connection is saved only in this browser, so connect each device you use. Nothing from Google is stored in the database.</p>
    </div>
  );
}
