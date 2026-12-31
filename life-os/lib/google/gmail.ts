import "server-only";
import { getGoogleAccess } from "@/lib/cloud/oauth";

/**
 * Cuenta de Gmail conectada (permiso de solo lectura), o null si no responde.
 * Por ahora solo comprueba la conexión: no se lee ni se guarda ningún correo.
 */
export async function getGmailAddress(): Promise<string | null> {
  try {
    const access = await getGoogleAccess("gmail");
    if (!access) return null;
    const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
      headers: { Authorization: `Bearer ${access.accessToken}` }, cache: "no-store", signal: AbortSignal.timeout(8000),
    });
    return res.ok ? (((await res.json()) as { emailAddress?: string }).emailAddress ?? null) : null;
  } catch {
    return null;
  }
}
