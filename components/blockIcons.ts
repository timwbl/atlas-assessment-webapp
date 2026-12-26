import { blockRegistry } from "@/lib/blockRegistry";
import type { AtlasIconName } from "./AtlasIcon";

export const blockIcons: Record<string, AtlasIconName> = Object.fromEntries(
  blockRegistry.flatMap(b => [[b.id, b.icon], [b.atlasId, b.icon]]),
);
