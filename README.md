# 10 More Steps

An Android app. Every day at 7pm, the app tells you how many steps you still need to beat your last day.

## The rules

- **Target:** beat (by at least 1 step) the most recent *average* day.
- **Bonus day:** a day with **more than 500 steps more** than the calendar day before it.
  Bonus days are skipped, so you're never chasing an unusually big day.
  Consecutive bonus days are all skipped.
- Example: Mon 5,000 → Tue 5,200 → Wed 8,000 (bonus, +2,800).
  On Thursday the target is to beat Tuesday's 5,200.
- With no step history yet, there's no target until the next day.

All of this is in `src/logic.ts`, and `npm test` checks it.

## Screens

- **Today:** steps to go, progress bar, the day you're beating, and any bonus days that were excluded.
- **Stats:**
  - This week vs last week (Monday start), and this month vs last month.
    Each shows "so far", "last period at the same point" (a like-for-like comparison) and "last period total", plus the daily average and a % change.
  - Distance per week for the last 8 weeks, shown only if the phone records walking/running distance.

## How the 7pm notification works

Phones don't let an app run at an exact time. Instead, the app re-schedules tonight's 7pm notification with the latest "steps to go" number:

- every time it's opened, and
- in the background roughly every 15 minutes or more, whenever Android allows it.

So the number is from the last refresh before 7pm. Battery savers on some phones (Samsung, Xiaomi, etc.) limit background work, so exclude the app from battery optimisation for best results. If no refresh happened, you get a generic "tap to see how many steps you need" reminder instead.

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
| `src/logic.ts` | Target, bonus-day and stats rules (pure, tested) |
| `src/health.ts` | Reads daily steps and distance from Health Connect |
| `src/reminder.ts` | Schedules the 7pm notifications |
| `src/background.ts` | Background refresh task |
| `App.tsx` | Today and Stats screens |
| `test/logic.test.ts` | Tests for the rules |
