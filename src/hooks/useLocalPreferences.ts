import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type { CurrencyCode } from '../types/domain';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export interface GroupLocalPreference {
  myParticipantId: string | null;
  lastPaymentMethodId: string | null;
}

export interface RecentGroup {
  id: string;
  name: string;
  baseCurrency: CurrencyCode;
  lastVisitedAt: string;
}

export interface LocalPreferencesState {
  theme: ThemePreference;
  groupPreferences: Record<string, GroupLocalPreference>;
  recentGroups: RecentGroup[];
}

export const LOCAL_PREFERENCES_STORAGE_KEY = 'moroso_prefs_v1';
export const MAX_RECENT_GROUPS = 20;

const DEFAULT_GROUP_PREFERENCE: GroupLocalPreference = {
  myParticipantId: null,
  lastPaymentMethodId: null,
};

export const DEFAULT_LOCAL_PREFERENCES: LocalPreferencesState = {
  theme: 'system',
  groupPreferences: {},
  recentGroups: [],
};

export const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: '#F7F6F2',
  dark: '#111113',
};

interface PreferencesSnapshot {
  state: LocalPreferencesState;
  resolvedTheme: ResolvedTheme;
}

const SERVER_SNAPSHOT: PreferencesSnapshot = {
  state: DEFAULT_LOCAL_PREFERENCES,
  resolvedTheme: 'light',
};

const storeListeners = new Set<() => void>();
let currentSnapshot: PreferencesSnapshot | null = null;
let detachGlobalListeners: (() => void) | null = null;

function notifyListeners(): void {
  storeListeners.forEach((listener) => listener());
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function parseLocalPreferences(raw: string | null): LocalPreferencesState {
  if (!raw) {
    return {
      theme: DEFAULT_LOCAL_PREFERENCES.theme,
      groupPreferences: {},
      recentGroups: [],
    };
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return { ...DEFAULT_LOCAL_PREFERENCES, groupPreferences: {}, recentGroups: [] };
    }

    const theme: ThemePreference =
      parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system'
        ? parsed.theme
        : 'system';

    const groupPreferences: Record<string, GroupLocalPreference> = {};
    if (isRecord(parsed.groupPreferences)) {
      for (const [groupId, entry] of Object.entries(parsed.groupPreferences)) {
        if (isRecord(entry)) {
          groupPreferences[groupId] = {
            myParticipantId:
              typeof entry.myParticipantId === 'string' && entry.myParticipantId.length > 0
                ? entry.myParticipantId
                : null,
            lastPaymentMethodId:
              typeof entry.lastPaymentMethodId === 'string' && entry.lastPaymentMethodId.length > 0
                ? entry.lastPaymentMethodId
                : null,
          };
        }
      }
    }

    const recentGroups: RecentGroup[] = [];
    if (Array.isArray(parsed.recentGroups)) {
      for (const item of parsed.recentGroups) {
        if (
          isRecord(item) &&
          typeof item.id === 'string' &&
          item.id.length > 0 &&
          typeof item.name === 'string' &&
          typeof item.baseCurrency === 'string' &&
          typeof item.lastVisitedAt === 'string'
        ) {
          recentGroups.push({
            id: item.id,
            name: item.name,
            baseCurrency: item.baseCurrency,
            lastVisitedAt: item.lastVisitedAt,
          });
        }
      }
    }

    recentGroups.sort((a, b) => (a.lastVisitedAt < b.lastVisitedAt ? 1 : a.lastVisitedAt > b.lastVisitedAt ? -1 : 0));

    return {
      theme,
      groupPreferences,
      recentGroups: recentGroups.slice(0, MAX_RECENT_GROUPS),
    };
  } catch {
    return { ...DEFAULT_LOCAL_PREFERENCES, groupPreferences: {}, recentGroups: [] };
  }
}

export function upsertRecentGroupList(
  current: ReadonlyArray<RecentGroup>,
  group: { id: string; name: string; baseCurrency: CurrencyCode },
  visitedAt: string = new Date().toISOString()
): RecentGroup[] {
  const filtered = current.filter((item) => item.id !== group.id);
  const next: RecentGroup[] = [
    {
      id: group.id,
      name: group.name,
      baseCurrency: group.baseCurrency,
      lastVisitedAt: visitedAt,
    },
    ...filtered,
  ];
  next.sort((a, b) => (a.lastVisitedAt < b.lastVisitedAt ? 1 : a.lastVisitedAt > b.lastVisitedAt ? -1 : 0));
  return next.slice(0, MAX_RECENT_GROUPS);
}

export function loadLocalPreferences(): LocalPreferencesState {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_LOCAL_PREFERENCES, groupPreferences: {}, recentGroups: [] };
  }
  try {
    return parseLocalPreferences(window.localStorage.getItem(LOCAL_PREFERENCES_STORAGE_KEY));
  } catch {
    return { ...DEFAULT_LOCAL_PREFERENCES, groupPreferences: {}, recentGroups: [] };
  }
}

function saveLocalPreferences(state: LocalPreferencesState): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(LOCAL_PREFERENCES_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignorar errores de cuota o modo privado sin romper la app
  }
}

export function resolveTheme(theme: ThemePreference, prefersDark: boolean): ResolvedTheme {
  if (theme === 'system') {
    return prefersDark ? 'dark' : 'light';
  }
  return theme;
}

function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function applyThemeToDocument(theme: ThemePreference): ResolvedTheme {
  const resolved = resolveTheme(theme, getSystemPrefersDark());
  if (typeof document !== 'undefined') {
    const isDark = resolved === 'dark';
    const targetColor = THEME_COLORS[resolved];
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = resolved;
    document.documentElement.style.backgroundColor = targetColor;
    if (document.body) {
      document.body.style.backgroundColor = targetColor;
    }

    // En iOS Safari / iOS 26 mutar meta.content in-place o tener tags con `media`
    // hace que Safari ignore el cambio dinámico; eliminamos todos y reinsertamos uno limpio.
    const existing = document.querySelectorAll('meta[name="theme-color"]');
    for (let i = 0; i < existing.length; i += 1) {
      existing[i]!.remove();
    }
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    meta.setAttribute('content', targetColor);
    document.head.appendChild(meta);
  }
  return resolved;
}

function getStoreSnapshot(): PreferencesSnapshot {
  if (currentSnapshot === null) {
    const state = loadLocalPreferences();
    currentSnapshot = {
      state,
      resolvedTheme: resolveTheme(state.theme, getSystemPrefersDark()),
    };
  }
  return currentSnapshot;
}

function getServerSnapshot(): PreferencesSnapshot {
  return SERVER_SNAPSHOT;
}

function syncStoreFromStorage(): void {
  const state = loadLocalPreferences();
  currentSnapshot = {
    state,
    resolvedTheme: resolveTheme(state.theme, getSystemPrefersDark()),
  };
  applyThemeToDocument(state.theme);
  notifyListeners();
}

function handleSystemThemeChange(): void {
  const snapshot = getStoreSnapshot();
  if (snapshot.state.theme !== 'system') {
    return;
  }
  const nextResolved = applyThemeToDocument('system');
  if (nextResolved !== snapshot.resolvedTheme) {
    currentSnapshot = {
      state: snapshot.state,
      resolvedTheme: nextResolved,
    };
    notifyListeners();
  }
}

function attachGlobalListeners(): void {
  if (detachGlobalListeners || typeof window === 'undefined') {
    return;
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === LOCAL_PREFERENCES_STORAGE_KEY) {
      syncStoreFromStorage();
    }
  };

  window.addEventListener('storage', handleStorage);

  const mediaQuery =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

  mediaQuery?.addEventListener('change', handleSystemThemeChange);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleSystemThemeChange);
  }
  window.addEventListener('pageshow', handleSystemThemeChange);

  detachGlobalListeners = () => {
    window.removeEventListener('storage', handleStorage);
    mediaQuery?.removeEventListener('change', handleSystemThemeChange);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleSystemThemeChange);
    }
    window.removeEventListener('pageshow', handleSystemThemeChange);
    detachGlobalListeners = null;
  };
}

function subscribeStore(listener: () => void): () => void {
  if (storeListeners.size === 0) {
    attachGlobalListeners();
  }
  storeListeners.add(listener);
  return () => {
    storeListeners.delete(listener);
    if (storeListeners.size === 0 && detachGlobalListeners) {
      detachGlobalListeners();
    }
  };
}

function updateStoreState(
  updater: (prev: LocalPreferencesState) => LocalPreferencesState
): void {
  const current = loadLocalPreferences();
  const next = updater(current);
  saveLocalPreferences(next);
  const resolvedTheme = resolveTheme(next.theme, getSystemPrefersDark());
  currentSnapshot = {
    state: next,
    resolvedTheme,
  };
  if (next.theme !== current.theme) {
    applyThemeToDocument(next.theme);
  }
  notifyListeners();
}

export interface UseLocalPreferencesReturn {
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: ThemePreference) => void;
  groupPreferences: Record<string, GroupLocalPreference>;
  getGroupPreference: (groupId: string) => GroupLocalPreference;
  setMyParticipantId: (groupId: string, participantId: string | null) => void;
  setLastPaymentMethodId: (groupId: string, paymentMethodId: string | null) => void;
  recentGroups: RecentGroup[];
  touchRecentGroup: (group: { id: string; name: string; baseCurrency: CurrencyCode }) => void;
  removeRecentGroup: (groupId: string) => void;
}

export function useLocalPreferences(): UseLocalPreferencesReturn {
  const snapshot = useSyncExternalStore(subscribeStore, getStoreSnapshot, getServerSnapshot);
  const { state, resolvedTheme } = snapshot;

  // Aplica la clase `dark` y `<meta name="theme-color">` al montar o cambiar el tema
  useEffect(() => {
    applyThemeToDocument(state.theme);
  }, [state.theme]);

  const setTheme = useCallback((theme: ThemePreference) => {
    updateStoreState((prev) => ({ ...prev, theme }));
  }, []);

  const getGroupPreference = useCallback(
    (groupId: string): GroupLocalPreference => {
      return state.groupPreferences[groupId] ?? DEFAULT_GROUP_PREFERENCE;
    },
    [state.groupPreferences]
  );

  const setMyParticipantId = useCallback(
    (groupId: string, participantId: string | null) => {
      if (!groupId) return;
      updateStoreState((prev) => {
        const existing = prev.groupPreferences[groupId] ?? DEFAULT_GROUP_PREFERENCE;
        return {
          ...prev,
          groupPreferences: {
            ...prev.groupPreferences,
            [groupId]: {
              ...existing,
              myParticipantId: participantId,
            },
          },
        };
      });
    },
    []
  );

  const setLastPaymentMethodId = useCallback(
    (groupId: string, paymentMethodId: string | null) => {
      if (!groupId) return;
      updateStoreState((prev) => {
        const existing = prev.groupPreferences[groupId] ?? DEFAULT_GROUP_PREFERENCE;
        return {
          ...prev,
          groupPreferences: {
            ...prev.groupPreferences,
            [groupId]: {
              ...existing,
              lastPaymentMethodId: paymentMethodId,
            },
          },
        };
      });
    },
    []
  );

  const touchRecentGroup = useCallback(
    (group: { id: string; name: string; baseCurrency: CurrencyCode }) => {
      if (!group.id) return;
      updateStoreState((prev) => ({
        ...prev,
        recentGroups: upsertRecentGroupList(prev.recentGroups, group),
      }));
    },
    []
  );

  const removeRecentGroup = useCallback((groupId: string) => {
    updateStoreState((prev) => ({
      ...prev,
      recentGroups: prev.recentGroups.filter((item) => item.id !== groupId),
    }));
  }, []);

  return {
    theme: state.theme,
    resolvedTheme,
    setTheme,
    groupPreferences: state.groupPreferences,
    getGroupPreference,
    setMyParticipantId,
    setLastPaymentMethodId,
    recentGroups: state.recentGroups,
    touchRecentGroup,
    removeRecentGroup,
  };
}
