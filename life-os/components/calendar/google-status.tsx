import Link from "next/link";
import { connectHref } from "@/components/settings/google-services";

const RESULTS: Record<string, string> = {
  denied: "Google wasn't connected because the permission wasn't granted.",
  error: "Google couldn't be connected. Please try again.",
  not_configured: "The Google connection isn't set up yet. Follow the Google steps in the LIFE OS README.",
};

/** Resultado al volver de Google. */
export function CloudNotice({ result }: { result?: string }) {
  const text = result && Object.hasOwn(RESULTS, result) ? RESULTS[result] : null;
  return text ? <p role="alert" className="mb-4 text-sm text-danger">{text}</p> : null;
}

/** Aviso sobre Google Calendar: conectar, dar permiso de edición o un problema al leerlo. */
export function GoogleCalendarStatus({ configured, connected, canWrite, error, returnTo }: {
  configured: boolean; connected: boolean; canWrite: boolean; error: boolean; returnTo: string;
}) {
  // El enlace de conexión es <a>, no Link: Next no debe precargarlo.
  const connect = (label: string) => <a href={connectHref("calendar", returnTo)} className="text-accent hover:underline">{label}</a>;
  if (!connected) return configured ? <p className="mb-4 text-xs text-muted">Google Calendar isn&apos;t connected on this device. {connect("Connect")}</p> : null;
  if (error) {
    return (
      <p role="alert" className="mb-4 text-sm text-danger">
        Some Google Calendar events couldn&apos;t be loaded. Reload the page, or check the connection in <Link href="/settings#google" className="underline">Settings</Link>.
      </p>
    );
  }
  if (!canWrite) return <p className="mb-4 text-xs text-muted">Google Calendar is connected as read-only. {connect("Allow editing")}</p>;
  return null;
}
