"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { fetchApprovals } from "@/lib/approval-actions";

/** Quantas pendências pedem ação de quem está logado (atualiza a cada navegação). */
export function useApprovalCount() {
  const pathname = usePathname();
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    fetchApprovals().then((d) => alive && setCount(d?.counts?.action ?? 0));
    return () => {
      alive = false;
    };
  }, [pathname]);
  return count;
}

export function ApprovalBadge({ className }: { className?: string }) {
  const count = useApprovalCount();
  if (!count) return null;
  return (
    <span className={cn("inline-flex min-w-5 h-5 items-center justify-center rounded-full bg-amber-500 px-1.5 text-[11px] font-bold text-white", className)}>
      {count}
    </span>
  );
}
