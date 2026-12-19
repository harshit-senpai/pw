import type { Plan, Story } from "./schemas";

/** Plain Markdown exports, so the plan and story can be pasted anywhere. */

export function planToMarkdown(plan: Plan & { total_hours: number }, year: number): string {
  const lines = [`# ${year}: ${plan.theme}`, "", plan.rationale, ""];
  for (const g of plan.goals) {
    lines.push(`## ${g.title}`, "", g.why, "");
    for (const m of g.milestones) lines.push(`- **${m.quarter}:** ${m.milestone}`);
    lines.push(
      "",
      `**Weekly habit:** ${g.weekly_habit} (about ${g.hours_per_week} h/week)`,
      "",
      `**Risk:** ${g.risk}`,
      "",
      `**Guardrail:** ${g.guardrail}`,
      "",
    );
  }
  if (plan.stop_doing.length) {
    lines.push("## Stop doing", "", ...plan.stop_doing.map((s) => `- ${s}`), "");
  }
  lines.push("## Capacity check", "", `Total: about ${plan.total_hours} hours per week.`, "", plan.capacity_check, "");
  return lines.join("\n");
}

export function storyToMarkdown(story: Story): string {
  const lines = [`# ${story.title}`, "", `*${story.subtitle}*`, ""];
  for (const s of story.sections) lines.push(`## ${s.heading}`, "", s.body, "");
  if (story.by_the_numbers.length) {
    lines.push("## By the numbers", "", ...story.by_the_numbers.map((n) => `- **${n.value}** ${n.label}`), "");
  }
  lines.push(story.closing, "");
  return lines.join("\n");
}
