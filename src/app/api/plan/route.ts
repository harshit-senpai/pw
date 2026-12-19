import { callStructured } from "@/lib/ai";
import { groundPlan } from "@/lib/grounding";
import { route } from "@/lib/http";
import { PLAN_SYSTEM, planTask } from "@/lib/prompts";
import { PlanOutput, PlanRequest, type PlanResponse } from "@/lib/schemas";

export const maxDuration = 300;

/** Converts the (possibly user-reshaped) insights into a realistic plan for next year. */
export const POST = route({ scope: "plan", limit: 6, body: PlanRequest }, async ({ insights, months, preferences }, request) => {
  const plan = await callStructured({
    system: PLAN_SYSTEM,
    task: planTask(insights, months, preferences),
    schema: PlanOutput,
    effort: "medium",
    signal: request.signal,
  });
  return groundPlan(plan, insights) satisfies PlanResponse;
});
