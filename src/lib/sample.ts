/**
 * A fictional year (2026) for a product designer, spread across four kinds of source.
 * Written to contain real patterns, a turning point, a blind spot and a few thin months,
 * so every feature has something to find.
 */

const journal = `# Journal 2026

## 2026-01-04
New year. Goals: run three times a week, ship the onboarding redesign, read 20 books. Feeling optimistic, if a bit tired from the holidays.

## 2026-01-19
Good week. Ran Monday, Wednesday, Saturday. Onboarding research interviews are going well, 6 done so far.

## 2026-02-09
Crunch on the onboarding launch. Worked until 11pm three nights in a row. Skipped every run this week. Told myself it's temporary.

## 2026-02-23
Launch went out. Activation is up but I feel flat rather than proud. Ordered takeout most nights. Slept badly.

## 2026-03-15
Still tired. Manager asked if I want to lead the new payments squad. I said I'd think about it. Part of me wants it, part of me is scared I'll stop designing.

## 2026-04-02
Said yes to leading the payments squad. Starting in May. Mixed feelings but mostly excited.

## 2026-04-27
Weekend hike with Priya. First time in ages I didn't check Slack for a whole day. Felt like myself again.

## 2026-05-11
First two weeks as squad lead. My calendar is wall-to-wall meetings. Haven't opened Figma once. I keep saying I'm fine.

## 2026-06-08
Hired a second designer, Leo. Feels good to build a team. Still no running.

## 2026-06-30
Mid-year check-in with myself: books read so far: 4. Runs since February: maybe 5. Work is going well on paper.

## 2026-07-20
Took a full week off in Goa. Read 3 books in a week. Came back with a clear head and an idea for a side project: a tiny app for tracking plant watering.

## 2026-08-17
Payments launch slipping. Late nights again. Snapped at Leo in a review and apologised the next day. Not proud of that.

## 2026-09-06
Payments v1 shipped. Team retro was honest and kind. I realised I've been protecting the team's focus time but not my own.

## 2026-09-28
Started blocking Tuesday and Thursday mornings as no-meeting time. First Tuesday I actually designed something. Joy.

## 2026-10-12
Signed up for a 10k in December. Ran twice this week.

## 2026-11-02
Side project: shipped the plant app to 30 friends. 12 use it daily. Tiny, but it's mine.

## 2026-11-23
Therapy session about the work-is-my-identity thing. Hard but useful. Want to keep going in the new year.

## 2026-12-14
Ran the 10k in 58 minutes. Cried a bit at the finish. Books this year: 11. Not 20, but more than I thought in June.
`;

const calendar = `date,event,duration_hours,category
2026-01-06,Onboarding research interviews,3,work
2026-01-13,Onboarding research interviews,3,work
2026-01-14,Running club,1,health
2026-01-21,Running club,1,health
2026-01-28,Design critique,1.5,work
2026-02-03,Launch war room,4,work
2026-02-05,Launch war room,4,work
2026-02-10,Launch war room,5,work
2026-02-12,Launch war room,5,work
2026-02-19,Onboarding launch,8,work
2026-03-10,1:1 with manager - career,1,work
2026-03-24,Dentist,1,personal
2026-04-15,Leadership training day 1,7,work
2026-04-16,Leadership training day 2,7,work
2026-04-26,Hike with Priya,6,personal
2026-05-04,Payments squad kickoff,3,work
2026-05-05,Stakeholder sync,1,work
2026-05-06,Stakeholder sync,1,work
2026-05-07,Hiring interviews,4,work
2026-05-12,Hiring interviews,4,work
2026-05-13,Roadmap planning,3,work
2026-06-02,Leo first day,2,work
2026-06-16,Quarterly planning,6,work
2026-07-13,Vacation - Goa,40,personal
2026-08-04,Payments war room,4,work
2026-08-11,Payments war room,5,work
2026-08-18,Payments war room,5,work
2026-08-25,Exec review - payments delay,2,work
2026-09-03,Payments v1 launch,8,work
2026-09-10,Team retro,2,work
2026-09-29,Focus block - no meetings,4,focus
2026-10-01,Focus block - no meetings,4,focus
2026-10-14,Running club,1,health
2026-10-21,Running club,1,health
2026-11-04,Therapy,1,health
2026-11-18,Therapy,1,health
2026-12-13,10k race,2,health
`;

const expenses = `date,description,amount_inr,category
2026-01-05,Running shoes,7499,health
2026-01-12,Books (3),1350,learning
2026-02-08,Food delivery,640,food
2026-02-09,Food delivery,720,food
2026-02-11,Food delivery,580,food
2026-02-13,Food delivery,910,food
2026-02-17,Food delivery,655,food
2026-02-21,Food delivery,700,food
2026-03-02,Food delivery,540,food
2026-03-18,Gym membership (unused),2500,health
2026-04-26,Trail snacks and cab,900,leisure
2026-05-15,Food delivery,610,food
2026-05-22,Food delivery,830,food
2026-06-10,Team lunch for Leo,4200,work
2026-07-12,Flights to Goa,9800,travel
2026-07-14,Homestay Goa,14500,travel
2026-07-16,Books (4),1900,learning
2026-08-08,Food delivery,700,food
2026-08-12,Food delivery,760,food
2026-08-14,Food delivery,690,food
2026-08-19,Food delivery,880,food
2026-08-21,Food delivery,720,food
2026-08-27,Food delivery,650,food
2026-09-30,Notebook and pens,450,work
2026-10-03,10k race registration,1200,health
2026-10-25,App store developer fee,2100,side project
2026-11-04,Therapy session,2500,health
2026-11-18,Therapy session,2500,health
2026-12-02,Books (2),980,learning
2026-12-13,Post-race brunch,1400,leisure
`;

const retro = `# Payments squad - project log

2026-05-20 - Week 3. Too many stakeholders, unclear owner for the checkout flow. We agreed Asha owns design decisions, Raj owns scope.

2026-07-01 - Scope grew by 40% since kickoff (added UPI autopay and invoices). Nobody pushed back. Timeline unchanged on paper.

2026-08-22 - Retro (mid-crunch): team morale low. Root cause: scope creep in June-July, and design reviews happening at 9pm. Action: freeze scope, reviews only in working hours.

2026-09-10 - Launch retro: v1 shipped 3 weeks late. Conversion on new checkout +8%. What went well: Leo's prototyping speed, honest stakeholder updates in September. What to change: say no to scope earlier; protect focus time for everyone, including the lead.
`;

export const SAMPLE_SOURCES = [
  { name: "journal-2026.md", content: journal },
  { name: "calendar-2026.csv", content: calendar },
  { name: "expenses-2026.csv", content: expenses },
  { name: "payments-project-log.txt", content: retro },
];
