import { COLORS, RADIUS, TONE_COLORS, type Tone } from '@weather-sdui/design-tokens';
import type { ScreenEnvelope } from '@weather-sdui/sdui-contract';
import type { AppActions } from '@weather-sdui/sdui-renderer-core';
import { DISPLAY_FONT, ScreenRenderer, ScreenSkeleton } from '@weather-sdui/ui-native';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { fetchScreen, runMutation } from './bff';
import { BFF_URL } from './config';
import { ROUTES, type AppRoute } from './modules';

type Load = { state: 'loading' } | { state: 'ready'; screen: ScreenEnvelope } | { state: 'failed'; message: string };

export function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Shell />
    </SafeAreaProvider>
  );
}

/** The app's frame: a header with the modules' pages, and the current page's server-driven screen. */
function Shell() {
  const [route, setRoute] = useState<AppRoute | undefined>(ROUTES[0]);
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: Tone | undefined } | undefined>();
  const [log, setLog] = useState('');
  const insets = useSafeAreaInsets();
  // Counts screen changes, so a slow reply cannot replace a screen that arrived after it was asked for.
  const turn = useRef(0);

  /** Loads a page. With `keep`, a failure leaves the screen already shown and says so. */
  const open = useCallback(async (target: AppRoute, params: Record<string, string>, keep = false) => {
    const mine = ++turn.current;
    try {
      const screen = await fetchScreen(target.screen, params);
      if (mine !== turn.current) return;
      setLoad({ state: 'ready', screen });
      setLog(`Screen query for ${screen.screenId}, version ${screen.version ?? '?'}`);
    } catch (error) {
      if (mine !== turn.current) return;
      if (keep) {
        setToast({ message: 'Could not refresh. Try again.', tone: 'danger' });
        setLog(`Screen query for ${target.screen}, no answer`);
        return;
      }
      setLoad({ state: 'failed', message: error instanceof Error ? error.message : String(error) });
    }
  }, []);

  useEffect(() => {
    if (route) void open(route, {});
  }, [route, open]);

  useEffect(() => {
    if (!toast) return;
    // role="status" is announced only in a browser; on a phone, ask the screen reader directly.
    if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(toast.message);
    const timer = setTimeout(() => setToast(undefined), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const refresh = async () => {
    if (!route) return;
    setRefreshing(true);
    const shown = load.state === 'ready' && load.screen.screenId === route.screen ? load.screen : undefined;
    await open(route, shown?.params ?? {}, shown !== undefined);
    setRefreshing(false);
  };

  const app: AppActions = {
    navigate(to) {
      const target = ROUTES.find((candidate) => candidate.path === to);
      if (target) setRoute(target);
      else setToast({ message: `This app has no page for ${to}.`, tone: 'warning' });
    },
    toast: (message, tone) => setToast({ message, tone }),
    async runMutation(name, variables) {
      const query = route?.module.mutations[name];
      if (!query) return undefined;
      try {
        const { status, reply } = await runMutation(name, query, variables);
        setLog(`POST /graphql ${name}, status ${status}`);
        return reply;
      } catch {
        setLog(`POST /graphql ${name}, no answer`);
        return undefined;
      }
    },
    showScreen: (screen) => {
      turn.current += 1;
      setLoad({ state: 'ready', screen });
    },
  };

  return (
    <SafeAreaView style={styles.frame} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Text style={styles.brand} role="heading">
          Weather SDUI
        </Text>
        {ROUTES.length > 1 ? (
          <View style={styles.tabs} role="tablist">
            {ROUTES.map((candidate) => (
              <Pressable key={candidate.path} role="tab" aria-selected={candidate === route} onPress={() => setRoute(candidate)} style={styles.tab}>
                <Text style={[styles.tabText, candidate === route && styles.tabActive]}>{candidate.title}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={[styles.page, { paddingBottom: 20 + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={COLORS.accent} colors={[COLORS.accent]} />}
      >
        {load.state === 'loading' ? <ScreenSkeleton /> : null}
        {load.state === 'failed' ? (
          <View style={styles.failed} role="alert" accessibilityLiveRegion="assertive">
            <Text style={styles.failedTitle}>The screen could not be loaded</Text>
            <Text style={styles.body}>{load.message}</Text>
            <Text style={styles.muted}>This app asks the BFF at {BFF_URL}. Check that it is running and that this device can reach it.</Text>
            <Pressable role="button" onPress={refresh} style={styles.retry}>
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : null}
        {load.state === 'ready' ? (
          <ScreenRenderer
            key={load.screen.screenId}
            spec={load.screen.spec}
            app={app}
            busy={refreshing}
            telemetry={(event) => console.warn('[sdui]', event)}
          />
        ) : null}
        {log ? <Text style={[styles.muted, { marginTop: 24 }]}>Last call: {log}</Text> : null}
      </ScrollView>

      {toast ? (
        <View style={[styles.toast, { bottom: insets.bottom + 16, borderLeftColor: TONE_COLORS[toast.tone ?? 'default'] }]} role="status" accessibilityLiveRegion="polite">
          <Text style={styles.body}>{toast.message}</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: COLORS.accentStrong },
  header: { paddingHorizontal: 20, paddingVertical: 12, backgroundColor: COLORS.accentStrong, gap: 8 },
  brand: { color: '#fff', fontFamily: DISPLAY_FONT, fontSize: 22 },
  tabs: { flexDirection: 'row', gap: 16 },
  tab: { minHeight: 44, justifyContent: 'center' },
  tabText: { color: '#fff', opacity: 0.8, fontWeight: '600' },
  tabActive: { opacity: 1, textDecorationLine: 'underline' },
  page: { flexGrow: 1, padding: 20, gap: 16, backgroundColor: COLORS.paper },
  body: { color: COLORS.ink, fontSize: 16, lineHeight: 24 },
  muted: { color: COLORS.muted, fontSize: 13 },
  failed: { gap: 8, padding: 16, borderWidth: 1, borderColor: COLORS.danger, borderRadius: RADIUS.sm, backgroundColor: COLORS.surface },
  failedTitle: { color: COLORS.ink, fontWeight: '600', fontSize: 16 },
  retry: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 20, justifyContent: 'center', borderRadius: 999, backgroundColor: COLORS.accent },
  retryText: { color: '#fff', fontWeight: '600' },
  toast: {
    position: 'absolute', left: 16, right: 16, padding: 14, borderRadius: RADIUS.sm, borderLeftWidth: 6,
    backgroundColor: COLORS.surface, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4,
  },
});
