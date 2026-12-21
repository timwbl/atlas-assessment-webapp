"use client";

import { createContext } from "react";
import type { BrandVariant } from "@/lib/brandAssets";
import type { Plan } from "@/lib/plusClient";

export const BrandContext = createContext<{ variant: BrandVariant; plan: Plan; introActive?: boolean; entryRings?: Set<string> }>({
  variant: "standard", plan: { mode: "loading" }
});
