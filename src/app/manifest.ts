import type { MetadataRoute } from "next";

/* Permite instalar el panel como app (iPhone: Compartir → Agregar a inicio). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Patronato · Panel admin",
    short_name: "Patronato",
    description: "Pagos por verificar, prospectos, inscritas y control del bot de WhatsApp",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#03234d",
    theme_color: "#03234d",
    icons: [
      { src: "/icon", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
