export interface CloudItem {
  id: string;
  name: string;
  isFolder: boolean;
  /** Id para abrir la carpeta dentro de LIFE OS; null si solo se puede abrir en la nube. */
  folderId: string | null;
  size: number | null;
  modified: string | null;
  url: string | null;
}
export interface CloudPage {
  items: CloudItem[];
  next: string | null;
}
