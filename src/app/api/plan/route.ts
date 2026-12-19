import { callStructured } from "@/lib/ai";
import { readJson, route } from "@/lib/http";
import { PLAN_SYSTEM } from "@/lib/prompts";
import { PlanOutput, PlanRequest } from "@/lib/schemas";

export const maxDuration = 300;

/** Converts the (possibly user-reshaped) insights into a realistic plan for next year. */
export const POST = route("plan", 6, async (request) => {
  const { insights, months, preferences } = await readJson(request, PlanRequest);
  const active = insights.filter((i) => i.status !== "withdrawn");

  const plan = await callStructured({
    system: PLAN_SYSTEM,
    task: `<insights>${JSON.stringify(active.map(({ id, kind, title, claim, confidence }) => ({ id, kind, title, claim, confidence })))}</insights>
<months>${JSON.stringify(months.map(({ month, energy, label }) => ({ month, energy, label })))}</months>
<preferences>
Hours per week available for these goals: ${preferences.hoursPerWeek}
Priorities: ${preferences.priorities || "(none given)"}
Constraints: ${preferences.constraints || "(none given)"}
</preferences>
Write the plan.`,
    schema: PlanOutput,
    effort: "medium",
  });

  const ids = new Set(active.map((i) => i.id));
  const goals = plan.goals.map((g) => ({ ...g, linked_insight_ids: g.linked_insight_ids.filter((id) => ids.has(id)) }));
  const totalHours = goals.reduce((n, g) => n + (Number.isFinite(g.hours_per_week) ? g.hours_per_week : 0), 0);

  return Response.json({
    ...plan,
    goals,
    total_hours: Math.round(totalHours * 10) / 10,
    fits: totalHours <= preferences.hoursPerWeek,
  });
});
