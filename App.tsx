import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  DailyTotals, PeriodComparison, addDays, dateKey, monthComparison, pctChange, targetFor,
  weekComparison, weeklyDistance,
} from './src/logic';
import {
  CARDS, type Card, MAX_REROLLS, MISSION_XP, type SavedState, TIER_NAMES, TIER_XP, bankXp, boxesWaiting, collection,
  completeMission, dayState, emptyState, levelFor, nextGoal, openBox, rerollMission, streakFor, tierReached, tiersFor,
  todaysMission, totalXp,
} from './src/motivation';
import { getDailyTotals, hasHealthAccess, requestHealthAccess } from './src/health';
import { refreshReminder, setUpNotifications } from './src/reminder';
import { registerBackgroundRefresh } from './src/background';
import { loadState, saveState } from './src/storage';

const fmt = (n: number) => Math.round(n).toLocaleString('en-GB');
const km = (m: number) => `${(m / 1000).toFixed(1)} km`;
const prettyDate = (k: string) =>
  new Date(k + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

const GREEN = '#22c55e';
const RARITY_COLOUR = { common: '#94a3b8', rare: '#60a5fa', legendary: '#fbbf24' } as const;

type Tab = 'today' | 'rewards' | 'stats';
const TAB_LABELS: Record<Tab, string> = { today: 'Today', rewards: 'Rewards', stats: 'Stats' };

export default function App() {
  const [tab, setTab] = useState<Tab>('today');
  const [steps, setSteps] = useState<DailyTotals | null>(null);
  const [distance, setDistance] = useState<DailyTotals | null>(null);
  const [saved, setSaved] = useState<SavedState>(emptyState());
  const [revealed, setRevealed] = useState<Card | null>(null);
  const [levelUp, setLevelUp] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const stepsRef = useRef<DailyTotals | null>(null);

  // 'checking' → 'needed' (show connect button) → 'granted'
  const [access, setAccess] = useState<'checking' | 'needed' | 'granted'>('checking');

  /** Bank XP, celebrate any new level, save, and refresh the nudges. */
  const commit = useCallback(async (next: SavedState, totals: DailyTotals) => {
    let s = bankXp(next, totals, new Date());
    const level = levelFor(totalXp(s)).level;
    if (level > (s.seenLevel ?? 1)) {
      if (s.seenLevel !== undefined) setLevelUp(level); // don't celebrate the very first load
      s = { ...s, seenLevel: level };
    } else if (s.seenLevel === undefined) {
      s = { ...s, seenLevel: level };
    }
    setSaved(s);
    try {
      await saveState(s);
    } catch {
      // Saving can fail on a full phone; the app still works for today.
    }
    refreshReminder(totals, s).catch(() => {});
    return s;
  }, []);

  const load = useCallback(async () => {
    try {
      setError(null);
      const s = await getDailyTotals('steps', 70); // enough for streaks, this month and last month
      stepsRef.current = s;
      setSteps(s);
      try {
        setDistance(await getDailyTotals('distance', 70));
      } catch {
        setDistance(null); // distance is optional
      }
      await commit(await loadState(), s);
    } catch (e: any) {
      setError(e?.message ?? 'Could not read your step data.');
    }
  }, [commit]);

  const update = useCallback(
    async (fn: (s: SavedState) => SavedState) => {
      if (!stepsRef.current) return;
      await commit(fn(saved), stepsRef.current);
    },
    [saved, commit],
  );

  const start = useCallback(async () => {
    try {
      await setUpNotifications();
      await registerBackgroundRefresh();
    } catch {
      // Reminders are optional; the app still works without them.
    }
    setAccess('granted');
    await load();
  }, [load]);

  // On launch, only CHECK for access. Never show the permission dialog here.
  useEffect(() => {
    (async () => {
      try {
        if (await hasHealthAccess()) await start();
        else setAccess('needed');
      } catch (e: any) {
        setAccess('needed');
        setError(e?.message ?? 'Could not reach Health Connect.');
      }
    })();
  }, [start]);

  useEffect(() => {
    if (access !== 'granted') return;
    const sub = AppState.addEventListener('change', (s) => s === 'active' && load());
    return () => sub.remove();
  }, [access, load]);

  const connect = async () => {
    try {
      setError(null);
      await requestHealthAccess();
      await start();
    } catch (e: any) {
      setError(e?.message ?? 'Step access was not allowed.');
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const onOpenBox = async (tier: 0 | 1 | 2 | 3) => {
    let card: Card | null = null;
    await update((s) => {
      const r = openBox(s, dateKey(new Date()), tier);
      card = r.card;
      return r.state;
    });
    setRevealed(card);
  };

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="light" />
      <Text style={styles.appName}>10 More Steps</Text>
      <ScrollView contentContainerStyle={styles.body} refreshControl={access === 'granted' ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#fff" /> : undefined}>
        {error && <Text style={styles.error}>{error}</Text>}
        {access === 'needed' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Connect your steps</Text>
            <Text style={styles.note}>10 More Steps reads your daily steps and walking distance from Health Connect to set your goals and show your stats.</Text>
            <Pressable onPress={connect} style={styles.button} accessibilityRole="button">
              <Text style={styles.buttonText}>Connect Health Connect</Text>
            </Pressable>
          </View>
        )}
        {(access === 'checking' || (access === 'granted' && !steps && !error)) && <ActivityIndicator color="#fff" style={{ marginTop: 60 }} />}
        {levelUp && (
          <Pressable onPress={() => setLevelUp(null)} style={[styles.card, styles.celebrate]} accessibilityRole="button">
            <Text style={styles.celebrateBig}>⬆️ Level {levelUp}!</Text>
            <Text style={styles.celebrateText}>You're now a {levelFor(totalXp(saved)).title}. Tap to close.</Text>
          </Pressable>
        )}
        {steps && tab === 'today' && (
          <TodayView
            steps={steps}
            saved={saved}
            revealed={revealed}
            onDone={() => update((s) => completeMission(s, dateKey(new Date())))}
            onSwap={() => update((s) => rerollMission(s, dateKey(new Date())))}
            onOpenBox={onOpenBox}
            onCloseReveal={() => setRevealed(null)}
          />
        )}
        {steps && tab === 'rewards' && <RewardsView steps={steps} saved={saved} />}
        {steps && tab === 'stats' && <StatsView steps={steps} distance={distance} />}
      </ScrollView>
      <View style={styles.tabs}>
        {(Object.keys(TAB_LABELS) as Tab[]).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && styles.tabActive]}>
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>{TAB_LABELS[t]}</Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}

// ---------- Today ----------

function TodayView(props: {
  steps: DailyTotals;
  saved: SavedState;
  revealed: Card | null;
  onDone: () => void;
  onSwap: () => void;
  onOpenBox: (tier: 0 | 1 | 2 | 3) => void;
  onCloseReveal: () => void;
}) {
  const { steps, saved, revealed } = props;
  const now = new Date();
  const k = dateKey(now);
  const today = steps[k] ?? 0;
  const tiers = tiersFor(steps, now);
  const tier = tiers ? tierReached(today, tiers) : 0;
  const streak = streakFor(steps, now);
  const level = levelFor(totalXp(saved));
  const mission = todaysMission(saved, k);
  const day = dayState(saved, k);
  const waiting = boxesWaiting(saved, k, tier);

  return (
    <>
      <LevelCard level={level} streak={streak.current} todayCounts={streak.todayCounts} restDays={streak.restDays} />

      {revealed && <RevealCard card={revealed} onClose={props.onCloseReveal} />}

      {waiting > 0 && !revealed && (
        <Pressable onPress={() => props.onOpenBox(tier)} style={[styles.card, styles.box]} accessibilityRole="button">
          <Text style={styles.boxEmoji}>🎁</Text>
          <Text style={styles.cardTitle}>{waiting > 1 ? `${waiting} mystery boxes waiting` : 'Mystery box earned!'}</Text>
          <Text style={styles.note}>Tap to open. What's inside?</Text>
        </Pressable>
      )}

      {tiers ? <GoalsCard today={today} tiers={tiers} /> : (
        <View style={styles.card}>
          <Text style={styles.big}>{fmt(today)}</Text>
          <Text style={styles.label}>steps today</Text>
          <Text style={styles.note}>No step history yet. Your three daily goals start tomorrow. Today, try the mission below.</Text>
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.label}>Today's mission</Text>
        <Text style={styles.mission}>{mission.emoji}  {mission.text}</Text>
        {day.done ? (
          <Text style={styles.doneText}>✓ Done! +{MISSION_XP} XP</Text>
        ) : (
          <View style={styles.buttonRow}>
            <Pressable onPress={props.onDone} style={[styles.button, { flex: 2 }]} accessibilityRole="button">
              <Text style={styles.buttonText}>I did it  +{MISSION_XP} XP</Text>
            </Pressable>
            <Pressable
              onPress={props.onSwap}
              disabled={day.rerolls >= MAX_REROLLS}
              style={[styles.button, styles.secondary, { flex: 1 }, day.rerolls >= MAX_REROLLS && { opacity: 0.4 }]}
              accessibilityRole="button"
            >
              <Text style={styles.secondaryText}>Swap ({MAX_REROLLS - day.rerolls})</Text>
            </Pressable>
          </View>
        )}
      </View>

      <WeekStrip steps={steps} history={streak.history} todayTier={tier} />

      <Text style={styles.footnote}>Nudges at 11am, 2pm and 7pm. They stay quiet once you've done everything.</Text>
    </>
  );
}

function LevelCard({ level, streak, todayCounts, restDays }: { level: ReturnType<typeof levelFor>; streak: number; todayCounts: boolean; restDays: number }) {
  return (
    <View style={styles.card}>
      <View style={styles.rowBetween}>
        <Text style={styles.cardTitle}>Lv {level.level} · {level.title}</Text>
        <Text style={styles.xp}>{fmt(level.xp)} XP</Text>
      </View>
      <View style={styles.bar}><View style={[styles.barFill, { width: `${(level.into / level.span) * 100}%`, backgroundColor: '#a78bfa' }]} /></View>
      <Text style={styles.note}>{fmt(level.span - level.into)} XP to level {level.level + 1}</Text>
      <View style={[styles.rowBetween, { marginTop: 12 }]}>
        <Text style={styles.streak}>🔥 {streak}-day streak{streak > 0 && !todayCounts ? ' (hit Easy to add today)' : ''}</Text>
        <Text style={styles.rest}>🛌 {restDays}</Text>
      </View>
      <Text style={styles.small}>Rest days protect your streak on a bad day. You earn one every 7 days you hit Easy.</Text>
    </View>
  );
}

function GoalsCard({ today, tiers }: { today: number; tiers: NonNullable<ReturnType<typeof tiersFor>> }) {
  const goal = nextGoal(today, tiers);
  const max = tiers.stretch;
  const rows: [1 | 2 | 3, number, string][] = [
    [1, tiers.easy, 'keeps your streak'],
    [2, tiers.steady, 'beats your last average day · 🎁'],
    [3, tiers.stretch, 'a proper push · 🎁 lucky box'],
  ];
  return (
    <View style={styles.card}>
      <Text style={styles.label}>{goal ? `Steps to ${TIER_NAMES[goal.level]}` : 'All three goals smashed 🎉'}</Text>
      <Text style={styles.big}>{fmt(goal ? goal.need : today)}</Text>
      <View style={styles.bar}>
        <View style={[styles.barFill, { width: `${Math.min(1, today / max) * 100}%` }]} />
        {[tiers.easy, tiers.steady].map((v) => (
          <View key={v} style={[styles.tick, { left: `${(v / max) * 100}%` }]} />
        ))}
      </View>
      <Text style={styles.note}>{fmt(today)} steps today</Text>
      {rows.map(([lvl, target, why]) => {
        const hit = today >= target;
        return (
          <View key={lvl} style={styles.tierRow}>
            <Text style={[styles.tierCheck, hit && { color: GREEN }]}>{hit ? '✓' : '○'}</Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.tierName, hit && { color: GREEN }]}>{TIER_NAMES[lvl]} · {fmt(target)}</Text>
              <Text style={styles.small}>{why} · +{TIER_XP[lvl] - TIER_XP[lvl - 1]} XP</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function RevealCard({ card, onClose }: { card: Card; onClose: () => void }) {
  return (
    <Pressable onPress={onClose} style={[styles.card, styles.reveal, { borderColor: RARITY_COLOUR[card.rarity] }]} accessibilityRole="button">
      <Text style={[styles.label, { color: RARITY_COLOUR[card.rarity] }]}>{card.rarity}</Text>
      <Text style={styles.revealEmoji}>{card.emoji}</Text>
      <Text style={styles.cardTitle}>{card.name}</Text>
      <Text style={styles.note}>Added to your collection. Tap to close.</Text>
    </Pressable>
  );
}

function WeekStrip({ steps, history, todayTier }: { steps: DailyTotals; history: ReturnType<typeof streakFor>['history']; todayTier: number }) {
  const now = new Date();
  const byDate = Object.fromEntries(history.map((d) => [d.date, d]));
  const days = Array.from({ length: 7 }, (_, i) => addDays(now, i - 6));
  return (
    <View style={styles.card}>
      <Text style={styles.label}>Last 7 days</Text>
      <View style={[styles.rowBetween, { marginTop: 10 }]}>
        {days.map((d, i) => {
          const k = dateKey(d);
          const isToday = i === 6;
          const h = byDate[k];
          const mark = isToday ? (todayTier >= 1 ? '🔥' : '·') : !h ? '–' : h.result === 'win' ? '🔥' : h.result === 'rest' ? '🛌' : '✗';
          return (
            <View key={k} style={styles.dayCell}>
              <Text style={styles.dayMark}>{mark}</Text>
              <Text style={styles.small}>{d.toLocaleDateString('en-GB', { weekday: 'narrow' })}</Text>
              <Text style={styles.tiny}>{steps[k] ? `${(steps[k] / 1000).toFixed(1)}k` : ''}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

// ---------- Rewards ----------

function RewardsView({ steps, saved }: { steps: DailyTotals; saved: SavedState }) {
  const level = levelFor(totalXp(saved));
  const streak = streakFor(steps, new Date());
  const found = collection(saved);
  const foundCount = CARDS.filter((c) => found[c.id]).length;
  const missions = Object.values(saved.days).filter((d) => d.done).length;
  return (
    <>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Lv {level.level} · {level.title}</Text>
        <Row label="Total XP" value={fmt(level.xp)} />
        <Row label="Current streak" value={`${streak.current} days`} />
        <Row label="Best streak (last 60 days)" value={`${streak.best} days`} />
        <Row label="Missions completed" value={fmt(missions)} />
      </View>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Collection · {foundCount}/{CARDS.length}</Text>
        <Text style={styles.note}>Hit Steady for a mystery box. Hit Stretch for a second, luckier one.</Text>
        <View style={styles.grid}>
          {CARDS.map((c) => {
            const n = found[c.id] ?? 0;
            return (
              <View key={c.id} style={[styles.cardCell, { borderColor: n ? RARITY_COLOUR[c.rarity] : '#334155' }]}>
                <Text style={styles.cellEmoji}>{n ? c.emoji : '❔'}</Text>
                <Text style={styles.cellName} numberOfLines={2}>{n ? c.name : c.rarity}</Text>
                {n > 1 && <Text style={styles.tiny}>×{n}</Text>}
              </View>
            );
          })}
        </View>
      </View>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>How XP works</Text>
        <Row label="Easy goal" value={`+${TIER_XP[1]}`} />
        <Row label="Steady goal" value={`+${TIER_XP[2] - TIER_XP[1]}`} />
        <Row label="Stretch goal" value={`+${TIER_XP[3] - TIER_XP[2]}`} />
        <Row label="Daily mission" value={`+${MISSION_XP}`} />
      </View>
    </>
  );
}

// ---------- Stats ----------

function Comparison({ title, thisLabel, lastLabel, c }: { title: string; thisLabel: string; lastLabel: string; c: PeriodComparison }) {
  const pct = pctChange(c.current, c.previousSamePoint);
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      <Row label={`${thisLabel} so far`} value={fmt(c.current)} />
      <Row label={`${lastLabel}, same point`} value={fmt(c.previousSamePoint)} />
      <Row label={`${lastLabel}, total`} value={fmt(c.previousFull)} />
      <Row label="Daily average" value={fmt(c.current / c.daysElapsed)} />
      {pct !== null && (
        <Text style={[styles.change, { color: pct >= 0 ? '#4ade80' : '#f87171' }]}>
          {pct >= 0 ? '▲' : '▼'} {Math.abs(pct)}% vs {lastLabel.toLowerCase()} at the same point
        </Text>
      )}
    </View>
  );
}

function StatsView({ steps, distance }: { steps: DailyTotals; distance: DailyTotals | null }) {
  const now = new Date();
  const target = targetFor(steps, now);
  const weeks = distance ? weeklyDistance(distance, now, 8) : [];
  const hasDistance = weeks.some((w) => w.metres > 0);
  return (
    <>
      {target && (
        <View style={styles.card}>
          <Text style={styles.label}>Steady goal is beating</Text>
          <Text style={styles.mid}>{fmt(target.baselineSteps)} steps</Text>
          <Text style={styles.note}>Your last average day: {prettyDate(target.baselineDate)}</Text>
          {target.skippedBonusDays.length > 0 && (
            <Text style={styles.bonus}>
              ⭐ Bonus day{target.skippedBonusDays.length > 1 ? 's' : ''} excluded:{' '}
              {target.skippedBonusDays.map(prettyDate).join(', ')} (over 500 more than the day before)
            </Text>
          )}
        </View>
      )}
      <Comparison title="This week vs last week" thisLabel="This week" lastLabel="Last week" c={weekComparison(steps, now)} />
      <Comparison title="This month vs last month" thisLabel="This month" lastLabel="Last month" c={monthComparison(steps, now)} />
      {hasDistance && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Distance per week</Text>
          {weeks.map((w, i) => (
            <Row key={w.weekStart} label={i === 0 ? 'This week' : `w/c ${prettyDate(w.weekStart)}`} value={km(w.metres)} />
          ))}
        </View>
      )}
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0f172a' },
  appName: { color: '#fff', fontSize: 22, fontWeight: '800', paddingHorizontal: 20, paddingTop: 16 },
  body: { padding: 20, gap: 14, paddingBottom: 40 },
  card: { backgroundColor: '#1e293b', borderRadius: 16, padding: 18 },
  cardTitle: { color: '#fff', fontSize: 17, fontWeight: '700', marginBottom: 6 },
  label: { color: '#94a3b8', fontSize: 14, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  big: { color: '#fff', fontSize: 56, fontWeight: '800', marginVertical: 6 },
  mid: { color: '#fff', fontSize: 28, fontWeight: '700', marginVertical: 4 },
  note: { color: '#cbd5e1', fontSize: 14, marginTop: 6 },
  small: { color: '#94a3b8', fontSize: 12, marginTop: 2 },
  tiny: { color: '#64748b', fontSize: 11 },
  bonus: { color: '#fbbf24', fontSize: 14, marginTop: 10 },
  bar: { height: 10, backgroundColor: '#334155', borderRadius: 5, overflow: 'hidden', marginTop: 8 },
  barFill: { height: '100%', backgroundColor: GREEN },
  tick: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: '#0f172a' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowLabel: { color: '#cbd5e1', fontSize: 15 },
  rowValue: { color: '#fff', fontSize: 15, fontWeight: '700' },
  change: { marginTop: 8, fontSize: 14, fontWeight: '700' },
  footnote: { color: '#64748b', fontSize: 13, textAlign: 'center' },
  error: { color: '#fca5a5', backgroundColor: '#450a0a', padding: 12, borderRadius: 10 },
  button: { marginTop: 14, backgroundColor: GREEN, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  buttonText: { color: '#052e16', fontSize: 16, fontWeight: '700' },
  buttonRow: { flexDirection: 'row', gap: 10 },
  secondary: { backgroundColor: '#334155' },
  secondaryText: { color: '#e2e8f0', fontSize: 15, fontWeight: '700' },
  xp: { color: '#a78bfa', fontSize: 15, fontWeight: '700' },
  streak: { color: '#fb923c', fontSize: 16, fontWeight: '700', flex: 1 },
  rest: { color: '#93c5fd', fontSize: 16, fontWeight: '700' },
  mission: { color: '#fff', fontSize: 20, fontWeight: '700', marginTop: 8 },
  doneText: { color: GREEN, fontSize: 16, fontWeight: '700', marginTop: 12 },
  tierRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  tierCheck: { color: '#64748b', fontSize: 20, width: 22, textAlign: 'center' },
  tierName: { color: '#fff', fontSize: 16, fontWeight: '700' },
  box: { alignItems: 'center', borderWidth: 2, borderColor: '#fbbf24' },
  boxEmoji: { fontSize: 56, marginBottom: 4 },
  reveal: { alignItems: 'center', borderWidth: 2 },
  revealEmoji: { fontSize: 72, marginVertical: 8 },
  celebrate: { backgroundColor: '#4c1d95', alignItems: 'center' },
  celebrateBig: { color: '#fff', fontSize: 28, fontWeight: '800' },
  celebrateText: { color: '#ede9fe', fontSize: 15, marginTop: 6, textAlign: 'center' },
  dayCell: { alignItems: 'center', width: 38 },
  dayMark: { fontSize: 20, color: '#94a3b8' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  cardCell: { width: '30%', flexGrow: 1, borderWidth: 1.5, borderRadius: 12, padding: 10, alignItems: 'center' },
  cellEmoji: { fontSize: 30 },
  cellName: { color: '#cbd5e1', fontSize: 12, textAlign: 'center', marginTop: 4, textTransform: 'capitalize' },
  tabs: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#1e293b' },
  tab: { flex: 1, paddingVertical: 14, alignItems: 'center' },
  tabActive: { borderTopWidth: 2, borderTopColor: GREEN },
  tabText: { color: '#64748b', fontSize: 15, fontWeight: '600' },
  tabTextActive: { color: '#fff' },
});
