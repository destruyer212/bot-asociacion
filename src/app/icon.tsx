import { appIcon } from "@/lib/app-icon";

/* Ícono de la pestaña y de la app instalada (Android / manifest) */
export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default function Icon() {
  return appIcon(512);
}
