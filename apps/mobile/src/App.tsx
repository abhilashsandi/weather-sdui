import { COLORS, RADIUS, type Tone } from '@weather-sdui/design-tokens';
import type { ScreenEnvelope } from '@weather-sdui/sdui-contract';
import type { AppActions } from '@weather-sdui/sdui-renderer-core';
import { DISPLAY_FONT, ScreenRenderer, ScreenSkeleton } from '@weather-sdui/ui-native';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { fetchMe, fetchPages, fetchScreen, ForbiddenError, runMutation, signIn, type Me } from './bff';
import { BFF_URL } from './config';
import { ROUTES, routesFrom, type AppRoute } from './modules';

const PROBLEM = new Set<Tone>(['warning', 'danger']);
/** Brighter than the text tones, to show up on the toast's dark background. */
const TOAST_TONES: Record<Tone, string> = { default: '#8a6f78', muted: '#8a6f78', success: '#1f9d55', warning: '#c2620f', danger: '#e0413f', info: '#3b78c4' };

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
  // Where the app is: a page, and the params it was opened with (such as a link's ?city=Austin).
  const [place, setPlace] = useState<{ route: AppRoute | undefined; params: Record<string, string> }>({ route: ROUTES[0], params: {} });
  const route = place.route;
  const setRoute = (next: AppRoute | undefined, params: Record<string, string> = {}) => setPlace({ route: next, params });
  // Who is signed in: a guest until the persona switch says otherwise.
  const [me, setMe] = useState<Me | undefined>();
  // Every page: the modules' own until the BFF lists them, with the ones published in the studio.
  const [all, setAll] = useState<AppRoute[]>(ROUTES);
  const routes = all.filter((candidate) => !candidate.requires || me?.entitlements.includes(candidate.requires));
  // The tabs leave out hidden pages; a link to one still opens it.
  const tabs = routes.filter((candidate) => !candidate.hidden);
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
      setLog(`Screen query for ${screen.screenId}, version ${screen.version ?? '?'}, ${screen.variant ? `the ${screen.variant} variant` : 'the default layout'}`);
    } catch (error) {
      if (mine !== turn.current) return;
      if (keep) {
        setToast({ message: 'Could not refresh. Try again.', tone: 'danger' });
        setLog(`Screen query for ${target.screen}, no answer`);
        return;
      }
      const message = error instanceof ForbiddenError ? `${target.title} needs the Expert persona. Choose it above.` : error instanceof Error ? error.message : String(error);
      setLoad({ state: 'failed', message });
    }
  }, []);

  useEffect(() => {
    if (place.route) void open(place.route, place.params);
  }, [place, open]);

  useEffect(() => {
    fetchMe().then(setMe, () => undefined);
    fetchPages().then((pages) => {
      const next = routesFrom(pages);
      if (next.length > 0) setAll(next);
    }, () => undefined);
  }, []);

  /** The demo sign-in, then the page again for the new persona (or the first page, if this one is not open to it). */
  const choosePersona = async (persona: string) => {
    try {
      const next = await signIn(persona);
      setMe(next);
      const stays = !route?.requires || next.entitlements.includes(route.requires);
      const shown = load.state === 'ready' && load.screen.screenId === route?.screen ? load.screen.params : place.params;
      setPlace(stays ? { route, params: shown } : { route: all[0], params: {} });
      setToast({ message: `Signed in as ${next.label}`, tone: 'info' });
    } catch {
      setToast({ message: 'Could not sign in. Try again.', tone: 'danger' });
    }
  };

  useEffect(() => {
    if (!toast) return;
    // role="status" is announced only in a browser; on a phone, ask the screen reader directly.
    if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(toast.message);
    // A problem stays longer than news, so there is time to read it.
    const timer = setTimeout(() => setToast(undefined), PROBLEM.has(toast.tone ?? 'default') ? 8000 : 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const refresh = async () => {
    if (!route) return;
    setRefreshing(true);
    const shown = load.state === 'ready' && load.screen.screenId === route.screen ? load.screen : undefined;
    await open(route, shown?.params ?? {}, shown !== undefined);
    setRefreshing(false);
  };

  /**
   * Opens a tab, keeping the place: a page in the same section (such as /weather and
   * /weather/alerts) gets the params of the screen shown now, so search once and every weather
   * page shows that place.
   */
  const openTab = (target: AppRoute) => {
    const section = (path: string) => path.split('/')[1] ?? '';
    const shown = load.state === 'ready' ? load.screen.params : place.params;
    setRoute(target, route && section(route.path) === section(target.path) ? shown : {});
  };

  const app: AppActions = {
    navigate(to) {
      // A link such as /weather/station?city=Austin: the page, and its params.
      const [path, query = ''] = to.split('?');
      const target = routes.find((candidate) => candidate.path === path);
      if (target) setRoute(target, Object.fromEntries(new URLSearchParams(query)));
      else setToast({ message: `This app has no page for ${to}.`, tone: 'warning' });
    },
    toast: (message, tone) => setToast({ message, tone }),
    async runMutation(name, variables) {
      const query = route?.module.mutations[name];
      if (!query) return undefined;
      try {
        const { status, reply } = await runMutation(name, query, variables, load.state === 'ready' ? load.screen.screenId : undefined);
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
        {me && me.personas.length > 0 ? (
          <View style={styles.personas} role="radiogroup" accessibilityLabel="Signed in as">
            <Text style={styles.personaLabel}>Signed in as</Text>
            {me.personas.map((option) => (
              <Pressable
                key={option.id}
                role="radio"
                aria-checked={option.id === me.persona}
                accessibilityHint={option.description}
                onPress={() => void choosePersona(option.id)}
                style={[styles.persona, option.id === me.persona && styles.personaChosen]}
              >
                <Text style={[styles.personaText, option.id === me.persona && styles.personaTextChosen]}>{option.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {tabs.length > 1 ? (
          <View style={styles.tabs} role="tablist">
            {tabs.map((candidate) => (
              <Pressable key={candidate.path} role="tab" aria-selected={candidate.path === route?.path} onPress={() => openTab(candidate)} style={styles.tab}>
                <Text style={[styles.tabText, candidate.path === route?.path && styles.tabActive]}>{candidate.title}</Text>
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
        <View style={[styles.toast, { bottom: insets.bottom + 16 }]} role="status" accessibilityLiveRegion="polite">
          <View style={[styles.toastIcon, { backgroundColor: TOAST_TONES[toast.tone ?? 'default'] }]} aria-hidden>
            <Text style={styles.toastGlyph}>{toast.tone === 'success' ? '✓' : PROBLEM.has(toast.tone ?? 'default') ? '!' : 'i'}</Text>
          </View>
          <Text style={styles.toastText}>{toast.message}</Text>
          <Pressable role="button" accessibilityLabel="Close message" hitSlop={8} onPress={() => setToast(undefined)} style={styles.toastClose}>
            <Text style={styles.toastCloseText}>✕</Text>
          </Pressable>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: COLORS.accentStrong },
  header: { paddingHorizontal: 20, paddingVertical: 12, backgroundColor: COLORS.accentStrong, gap: 8 },
  brand: { color: '#fff', fontFamily: DISPLAY_FONT, fontSize: 22 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 },
  tab: { minHeight: 44, justifyContent: 'center' },
  tabText: { color: '#fff', opacity: 0.8, fontWeight: '600' },
  tabActive: { opacity: 1, textDecorationLine: 'underline' },
  personas: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  personaLabel: { color: '#fff', opacity: 0.85, fontSize: 13, fontWeight: '600' },
  persona: { minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.6)' },
  personaChosen: { backgroundColor: '#fff', borderColor: '#fff' },
  personaText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  personaTextChosen: { color: COLORS.accentStrong },
  page: { flexGrow: 1, padding: 20, gap: 16, backgroundColor: COLORS.paper },
  body: { color: COLORS.ink, fontSize: 16, lineHeight: 24 },
  muted: { color: COLORS.muted, fontSize: 13 },
  failed: { gap: 8, padding: 16, borderWidth: 1, borderColor: COLORS.danger, borderRadius: RADIUS.sm, backgroundColor: COLORS.surface },
  failedTitle: { color: COLORS.ink, fontWeight: '600', fontSize: 16 },
  retry: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 20, justifyContent: 'center', borderRadius: 999, backgroundColor: COLORS.accent },
  retryText: { color: '#fff', fontWeight: '600' },
  toast: {
    position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12, paddingLeft: 14, paddingRight: 8,
    borderRadius: RADIUS.sm, backgroundColor: COLORS.ink, shadowColor: '#000', shadowOpacity: 0.28, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 8,
  },
  toastIcon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  toastGlyph: { color: '#fff', fontWeight: '700', fontSize: 15 },
  toastText: { flex: 1, color: '#fff', fontSize: 15, lineHeight: 21, paddingTop: 3 },
  toastClose: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  toastCloseText: { color: 'rgba(255,255,255,0.7)', fontSize: 14 },
});
