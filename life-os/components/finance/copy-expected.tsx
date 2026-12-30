"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { copyExpected } from "@/lib/finance/expected-actions";

export function CopyExpectedButton({ month }: { month: string }) {
  const [pending, setPending] = useState(false);
  return (
    <Button size="sm" variant="ghost" disabled={pending} onClick={async () => {
      setPending(true);
      const r = await copyExpected(month);
      setPending(false);
      if (!r.ok) return void toast.error(r.error);
      toast.success(`${r.count} ${r.count === 1 ? "expectation" : "expectations"} copied from last month`);
    }}>
      <Copy /> Copy from last month
    </Button>
  );
}
