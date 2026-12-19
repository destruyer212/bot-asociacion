import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

/** Ícono de la app (escudo sobre azul marino) en el tamaño pedido. Sirve para el iPhone y Android. */
export async function appIcon(size: number) {
  const data = await readFile(join(process.cwd(), "public/img/escudo.jpg"));
  const src = `data:image/jpeg;base64,${data.toString("base64")}`;
  const pad = Math.round(size * 0.08);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#03234d" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse solo acepta <img> */}
        <img src={src} width={size - pad * 2} height={size - pad * 2} alt="" style={{ borderRadius: size * 0.18 }} />
      </div>
    ),
    { width: size, height: size },
  );
}
