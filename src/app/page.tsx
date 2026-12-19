import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { adminHostAllowed, isAdmin } from "@/lib/admin";
import { LoginForm } from "./login-form";
import { AdminApp, type Params } from "./dashboard";

export const metadata: Metadata = { title: { absolute: "Patronato · Panel admin" }, robots: { index: false } };

export default function Home({ searchParams }: { searchParams: Params }) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#f3f5f9] lg:border-l-[16rem] lg:border-[var(--pat-navy)]" />}>
      <Gate searchParams={searchParams} />
    </Suspense>
  );
}

/** El panel solo lo ve quien entró con la clave (en tu PC queda abierto) */
async function Gate({ searchParams }: { searchParams: Params }) {
  if (!(await adminHostAllowed())) redirect("/inscripcion");
  return (await isAdmin()) ? <AdminApp searchParams={searchParams} /> : <LoginForm />;
}
