import { appIcon } from "@/lib/app-icon";

/* Ícono cuando se agrega el panel a la pantalla de inicio del iPhone */
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return appIcon(180);
}
