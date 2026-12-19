"use client";

import { Printer } from "lucide-react";

export function PrintButton() {
  return (
    <button
      onClick={() => window.print()}
      className="flex items-center gap-2 rounded-full bg-[var(--pat-navy)] px-4 py-2 text-sm font-bold text-white shadow-lg transition hover:bg-[var(--pat-navy-2)]"
    >
      <Printer className="size-4" /> Imprimir
    </button>
  );
}
