# 10 More Steps

An Android app that gets you walking a bit more and leaving the house every day, without the goals feeling impossible or getting boring.

## Three daily goals

| Goal | What it is | Reward |
|---|---|---|
| **Easy** | About 60% of a typical day (median of your last 7 days with steps), at least 500 | Keeps your streak · +10 XP |
| **Steady** | Beat your most recent *average* day by at least 1 step (the original rule, below) | 🎁 mystery box · +15 XP |
| **Stretch** | Steady + at least 1,000 steps (or +20%), rounded up | 🎁 a second, luckier box · +25 XP |

### The Steady rule

- **Target:** beat (by at least 1 step) the most recent *average* day.
- **Bonus day:** a day with **more than 500 steps more** than the calendar day before it.
  Bonus days are skipped, so you're never chasing an unusually big day.
  Consecutive bonus days are all skipped.
- Example: Mon 5,000 → Tue 5,200 → Wed 8,000 (bonus, +2,800).
  On Thursday the target is to beat Tuesday's 5,200.
- With no step history yet, there are no goals until the next day.

## Forgiving streak

- Hitting **Easy** adds a day to your 🔥 streak.
- Miss a day and a 🛌 **rest day** covers it, so one bad day doesn't wipe you out.
- You start with 1 rest day and earn another every 7 winning days (max 2).
- Only when you miss with no rest days left does the streak reset.

## Daily mission

A small "get out of the house" quest each day (walk to a post box, spot 3 birds, get somewhere you can see Peel Tower…).
Tap **I did it** for +20 XP. Don't fancy it? **Swap** it, up to twice a day.

## XP, levels and the collection

- XP is banked per day on the phone, so it never goes down, even after old days drop out of Health Connect.
- Levels go from *Sofa Scout* to *Legend of the Irwell*, and a banner celebrates each new one.
- Mystery boxes hold cards (common, rare, legendary). Collect them all on the **Rewards** tab.

## Screens

- **Today:** level and XP, streak and rest days, any mystery boxes, the three goals, the mission, and the last 7 days.
- **Rewards:** level, best streak, missions done, and your card collection.
- **Stats:**
  - What the Steady goal is beating, and any bonus days excluded.
  - This week vs last week (Monday start), and this month vs last month.
    Each shows "so far", "last period at the same point" (a like-for-like comparison) and "last period total", plus the daily average and a % change.
  - Distance per week for the last 8 weeks, shown only if the phone records walking/running distance.

All the rules live in `src/logic.ts` and `src/motivation.ts`, and `npm test` checks them.

## How the nudges work

There are three nudges a day: **11am** (today's mission), **2pm** (catch the daylight) and **7pm** (streak check).
Phones don't let an app run at an exact time, so instead the app re-schedules today's nudges with the latest numbers:

- every time it's opened, and
- in the background roughly every 15 minutes or more, whenever Android allows it.

So the numbers are from the last refresh before each nudge, and a nudge is skipped when there's nothing useful to say (for example, all goals and the mission are done). Battery savers on some phones (Samsung, Xiaomi, etc.) limit background work, so exclude the app from battery optimisation for best results. If no refresh happened, you get a general reminder instead.

## Running it

It needs a **development build**. Expo Go can't access Health Connect.

```bash
npm install
npm test                  # check the step rules
npx expo run:android      # Android Studio + a phone with Health Connect (built in from Android 14)
```

Or build an installable APK in the cloud with EAS: `npx eas build -p android --profile development`. No Android Studio needed.

Before publishing:

1. Change the `package` in `app.json` from `com.example.tenmoresteps`.
2. Google Play requires a Health Connect permissions declaration and a privacy policy.

## Files

| File | What it does |
|---|---|
| `src/logic.ts` | Steady target, bonus-day and stats rules (pure, tested) |
| `src/motivation.ts` | Three goals, streak, missions, XP, levels, mystery boxes, nudge text (pure, tested) |
| `src/storage.ts` | Saves missions, cards and XP on the phone |
| `src/health.ts` | Reads daily steps and distance from Health Connect |
| `src/reminder.ts` | Schedules the 11am, 2pm and 7pm nudges |
| `src/background.ts` | Background refresh task |
| `App.tsx` | Today, Rewards and Stats screens |
| `test/*.test.ts` | Tests for the rules |
