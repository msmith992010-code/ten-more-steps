import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  DailyTotals, PeriodComparison, dateKey, monthComparison, pctChange, stepsNeeded, targetFor,
  weekComparison, weeklyDistance,
} from './src/logic';
import { getDailyTotals, hasHealthAccess, requestHealthAccess } from './src/health';
import { refreshReminder, setUpNotifications } from './src/reminder';
import { registerBackgroundRefresh } from './src/background';

const fmt = (n: number) => Math.round(n).toLocaleString('en-GB');
const km = (m: number) => `${(m / 1000).toFixed(1)} km`;
const prettyDate = (k: string) =>
  new Date(k + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

type Tab = 'today' | 'stats';

export default function App() {
  const [tab, setTab] = useState<Tab>('today');
  const [steps, setSteps] = useState<DailyTotals | null>(null);
  const [distance, setDistance] = useState<DailyTotals | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // 'checking' → 'needed' (show connect button) → 'granted'
  const [access, setAccess] = useState<'checking' | 'needed' | 'granted'>('checking');

  const load = useCallback(async () => {
    try {
      setError(null);
      const s = await getDailyTotals('steps', 70); // enough for this + last month
      setSteps(s);
      try {
        setDistance(await getDailyTotals('distance', 70));
      } catch {
        setDistance(null); // distance is optional
      }
      await refreshReminder();
    } catch (e: any) {
      setError(e?.message ?? 'Could not read your step data.');
    }
  }, []);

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

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="light" />
      <Text style={styles.appName}>10 More Steps</Text>
      <ScrollView contentContainerStyle={styles.body} refreshControl={access === 'granted' ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#fff" /> : undefined}>
        {error && <Text style={styles.error}>{error}</Text>}
        {access === 'needed' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Connect your steps</Text>
            <Text style={styles.note}>10 More Steps reads your daily steps and walking distance from Health Connect to set your target and show your stats.</Text>
            <Pressable onPress={connect} style={styles.button} accessibilityRole="button">
              <Text style={styles.buttonText}>Connect Health Connect</Text>
            </Pressable>
          </View>
        )}
        {(access === 'checking' || (access === 'granted' && !steps && !error)) && <ActivityIndicator color="#fff" style={{ marginTop: 60 }} />}
        {steps && tab === 'today' && <TodayView steps={steps} />}
        {steps && tab === 'stats' && <StatsView steps={steps} distance={distance} />}
      </ScrollView>
      <View style={styles.tabs}>
        {(['today', 'stats'] as Tab[]).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && styles.tabActive]}>
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>{t === 'today' ? 'Today' : 'Stats'}</Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}

function TodayView({ steps }: { steps: DailyTotals }) {
  const now = new Date();
  const today = steps[dateKey(now)] ?? 0;
  const target = targetFor(steps, now);

  if (!target) {
    return (
      <View style={styles.card}>
        <Text style={styles.big}>{fmt(today)}</Text>
        <Text style={styles.label}>steps today</Text>
        <Text style={styles.note}>No step history yet. From tomorrow, your target is to beat today.</Text>
      </View>
    );
  }

  const need = stepsNeeded(target, today);
  const goal = target.baselineSteps + 1;
  const progress = Math.min(1, today / goal);

  return (
    <>
      <View style={styles.card}>
        <Text style={styles.label}>{need === 0 ? 'Target beaten 🎉' : 'Steps to go'}</Text>
        <Text style={styles.big}>{need === 0 ? fmt(today) : fmt(need)}</Text>
        <View style={styles.bar}><View style={[styles.barFill, { width: `${progress * 100}%` }]} /></View>
        <Text style={styles.note}>{fmt(today)} of {fmt(goal)} steps</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.label}>Beating</Text>
        <Text style={styles.mid}>{fmt(target.baselineSteps)} steps</Text>
        <Text style={styles.note}>Your last average day: {prettyDate(target.baselineDate)}</Text>
        {target.skippedBonusDays.length > 0 && (
          <Text style={styles.bonus}>
            ⭐ Bonus day{target.skippedBonusDays.length > 1 ? 's' : ''} excluded:{' '}
            {target.skippedBonusDays.map(prettyDate).join(', ')} (over 500 more than the day before)
          </Text>
        )}
      </View>
      <Text style={styles.footnote}>You'll get a reminder at 7pm with how many steps are left.</Text>
    </>
  );
}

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
  const weeks = distance ? weeklyDistance(distance, now, 8) : [];
  const hasDistance = weeks.some((w) => w.metres > 0);
  return (
    <>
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
  cardTitle: { color: '#fff', fontSize: 17, fontWeight: '700', marginBottom: 10 },
  label: { color: '#94a3b8', fontSize: 14, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  big: { color: '#fff', fontSize: 56, fontWeight: '800', marginVertical: 6 },
  mid: { color: '#fff', fontSize: 28, fontWeight: '700', marginVertical: 4 },
  note: { color: '#cbd5e1', fontSize: 14, marginTop: 6 },
  bonus: { color: '#fbbf24', fontSize: 14, marginTop: 10 },
  bar: { height: 10, backgroundColor: '#334155', borderRadius: 5, overflow: 'hidden', marginTop: 8 },
  barFill: { height: '100%', backgroundColor: '#22c55e' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  rowLabel: { color: '#cbd5e1', fontSize: 15 },
  rowValue: { color: '#fff', fontSize: 15, fontWeight: '700' },
  change: { marginTop: 8, fontSize: 14, fontWeight: '700' },
  footnote: { color: '#64748b', fontSize: 13, textAlign: 'center' },
  error: { color: '#fca5a5', backgroundColor: '#450a0a', padding: 12, borderRadius: 10 },
  button: { marginTop: 16, backgroundColor: '#22c55e', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  buttonText: { color: '#052e16', fontSize: 16, fontWeight: '700' },
  tabs: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#1e293b' },
  tab: { flex: 1, paddingVertical: 14, alignItems: 'center' },
  tabActive: { borderTopWidth: 2, borderTopColor: '#22c55e' },
  tabText: { color: '#64748b', fontSize: 15, fontWeight: '600' },
  tabTextActive: { color: '#fff' },
});
