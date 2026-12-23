import { sweepDeals } from "../../lib/christmasBilling";

// UTC. Includes 23:00 UTC on 31 December, midnight in Switzerland.
export const config = { schedule: "* * 23-31 12 *" };
export default async function closeCheckouts() {
  await sweepDeals();
}
