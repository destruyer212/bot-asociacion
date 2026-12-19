import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Links cortos para redes: /inscribete abre la inscripción para elegir taller
  async redirects() {
    return [
      { source: "/inscribete", destination: "/inscripcion", permanent: false },
      { source: "/inscribirme", destination: "/inscripcion", permanent: false },
    ];
  },
  turbopack: {
    // Esta carpeta es su propio proyecto (aunque esté dentro de otra carpeta con proyectos)
    root: path.join(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
