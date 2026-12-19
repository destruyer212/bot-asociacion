import type { Metadata } from "next";
import QRCode from "qrcode";
import { ORG } from "@/lib/info";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: { absolute: "Cartel de reseñas · Patronato" }, robots: { index: false } };

/* Cartel para imprimir y pegar en el local: escanean el QR y opinan en Google Maps. */

export default async function ReviewPoster() {
  const qr = await QRCode.toString(ORG.review, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#03234d", light: "#ffffff" } });

  return (
    <main className="min-h-dvh bg-[#e9edf3] py-8 font-[family-name:var(--font-pat)] print:bg-white print:py-0">
      <div className="mx-auto mb-5 flex max-w-[148mm] items-center justify-between gap-3 px-2 print:hidden">
        <p className="text-sm text-[#55627a]">Imprímelo en A5 o A4 y pégalo en recepción y en el aula.</p>
        <PrintButton />
      </div>

      <article className="mx-auto flex aspect-[148/210] w-full max-w-[148mm] flex-col overflow-hidden rounded-3xl bg-white shadow-2xl shadow-[#03234d]/15 print:rounded-none print:shadow-none">
        <header className="relative bg-[var(--pat-navy)] px-8 pt-8 pb-14 text-center text-white">
          {/* eslint-disable-next-line @next/next/no-img-element -- imagen chica para imprimir */}
          <img src="/img/escudo.jpg" alt="" className="mx-auto size-16 rounded-full ring-4 ring-[var(--pat-gold)]" />
          <p className="mt-3 text-[11px] font-bold tracking-[.25em] text-[var(--pat-gold)] uppercase">{ORG.name}</p>
          <h1 className="mt-3 text-[34px] leading-[1.05] font-extrabold tracking-tight">
            ¿Te gustó
            <br />
            tu taller?
          </h1>
          <div className="absolute inset-x-0 -bottom-px h-8 rounded-t-[50%] bg-white" />
        </header>

        <div className="flex flex-1 flex-col items-center px-8 pb-8 text-center">
          <p className="text-lg font-bold text-[var(--pat-navy)]">Cuéntanos en Google</p>
          <div className="mt-1 flex gap-1 text-[26px] text-[var(--pat-gold)]" aria-hidden>
            ★★★★★
          </div>

          <div className="mt-5 rounded-3xl bg-white p-4 shadow-[0_0_0_3px_var(--pat-gold),0_10px_30px_-10px_rgba(3,35,77,.35)]">
            <div className="size-[52mm] [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: qr }} />
          </div>

          <ol className="mt-6 space-y-1.5 text-left text-sm text-[#3a4660]">
            <li>
              <b className="text-[var(--pat-navy)]">1.</b> Abre la cámara y apunta al código
            </li>
            <li>
              <b className="text-[var(--pat-navy)]">2.</b> Elige tus estrellas y escribe cómo te fue
            </li>
            <li>
              <b className="text-[var(--pat-navy)]">3.</b> ¡Listo! Gracias por ayudarnos 💛
            </li>
          </ol>

          <p className="mt-auto pt-6 text-[11px] text-[#8b95a7]">Tu opinión ayuda a que más personas se animen a aprender y emprender.</p>
        </div>
      </article>
    </main>
  );
}
