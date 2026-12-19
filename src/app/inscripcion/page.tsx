import type { Metadata } from "next";
import { and, desc, eq } from "drizzle-orm";
import { io } from "next/cache";
import { Suspense } from "react";
import { db } from "@/db";
import { patEnrollments } from "@/db/schema";
import { PAT_KEY } from "@/lib/bot";
import { tallerById } from "@/lib/info";
import { verifyBookingToken } from "@/lib/link-token";
import { EnrollFlow } from "./flow";

export const metadata: Metadata = { title: "Inscríbete", robots: { index: false } };

export default function InscripcionPage(props: PageProps<"/inscripcion">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[var(--pat-navy)]" />}>
      <Inscripcion {...props} />
    </Suspense>
  );
}

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

async function Inscripcion({ searchParams }: PageProps<"/inscripcion">) {
  const sp = await searchParams;
  await io(); // el link firmado vence: se revisa en cada visita
  const token = str(sp.t);
  const wa = verifyBookingToken(PAT_KEY, token);
  // Si ya se inscribió antes con este número, no le volvemos a pedir el nombre
  const peru = wa && /^519\d{8}$/.test(wa) ? wa : null;
  const prev = peru
    ? await db.query.patEnrollments.findFirst({ where: and(eq(patEnrollments.phone, peru.slice(-9))), orderBy: desc(patEnrollments.createdAt), columns: { name: true, email: true } })
    : null;
  return (
    <EnrollFlow
      token={wa ? token : undefined}
      expired={!!token && !wa}
      waLocal={peru?.slice(-9)}
      knownName={prev?.name}
      knownEmail={prev?.email ?? undefined}
      initialTaller={tallerById(str(sp.taller))?.id}
      embed={sp.embed === "1"}
    />
  );
}
