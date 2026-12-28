import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Moon,
  Plus,
  Sun,
  X,
} from 'lucide-react';
import { BottomSheet } from '../components/ui/BottomSheet';
import { BrandLogo } from '../components/ui/BrandLogo';
import { Collapsible } from '../components/ui/Collapsible';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { GroupIconBadge, ParticipantAvatar } from '../components/ui/ParticipantAvatar';
import { FREQUENT_CURRENCIES } from '../constants/defaults';
import { useLocalPreferences, type RecentGroup } from '../hooks/useLocalPreferences';
import { fetchLiveExchangeRates } from '../lib/exchangeRates';
import { isFirebaseConfigured } from '../lib/firebase';
import { extractGroupCode } from '../lib/format';
import { createGroup } from '../services/groupService';
import { CurrencyCodeSchema, type CurrencyCode } from '../types/domain';

const REQUIRED_ENV_VARS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

interface DraftParticipant {
  tempId: string;
  name: string;
}

function makeTempId(): string {
  return `tmp_${Math.random().toString(36).slice(2, 10)}`;
}

export function HomePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    resolvedTheme,
    setTheme,
    recentGroups,
    setMyParticipantId,
    touchRecentGroup,
    removeRecentGroup,
  } = useLocalPreferences();

  // Estado del formulario "Unirme"
  const [joinInput, setJoinInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);

  // Edición protegida de grupos recientes
  const [editingRecents, setEditingRecents] = useState(false);
  const [groupToRemove, setGroupToRemove] = useState<RecentGroup | null>(null);

  // Estado del BottomSheet "Crear grupo"
  const [createOpen, setCreateOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>('USD');
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const [customCurrencyMode, setCustomCurrencyMode] = useState(false);
  const [customCurrency, setCustomCurrency] = useState('');
  const [participantInput, setParticipantInput] = useState('');
  const [participants, setParticipants] = useState<DraftParticipant[]>([]);
  const [myTempId, setMyTempId] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [isNavigatingToCreated, setIsNavigatingToCreated] = useState(false);
  const navigateTimerRef = useRef<number | null>(null);

  const shouldAutoRedirect =
    isFirebaseConfigured &&
    recentGroups.length > 0 &&
    searchParams.get('choose') !== '1' &&
    !isNavigatingToCreated;

  // Auto-entrada al último grupo usado salvo que el usuario pida explícitamente elegir
  useEffect(() => {
    if (shouldAutoRedirect) {
      navigate(`/g/${recentGroups[0]!.id}`, { replace: true });
    }
  }, [shouldAutoRedirect, recentGroups, navigate]);

  useEffect(() => {
    return () => {
      if (navigateTimerRef.current !== null) {
        window.clearTimeout(navigateTimerRef.current);
      }
    };
  }, []);

  const toggleTheme = () => {
    setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
  };

  const handleJoinSubmit = (event: FormEvent) => {
    event.preventDefault();
    const code = extractGroupCode(joinInput);
    if (!code) {
      setJoinError('Pegá un link válido o un código de 12 caracteres.');
      return;
    }
    setJoinError(null);
    navigate(`/g/${code}`);
  };

  const handleAddParticipant = () => {
    const trimmed = participantInput.trim();
    if (!trimmed) return;
    if (trimmed.length > 60) {
      setCreateError('El nombre no puede tener más de 60 caracteres.');
      return;
    }
    if (participants.length >= 50) {
      setCreateError('Podés sumar hasta 50 participantes.');
      return;
    }
    const next: DraftParticipant = { tempId: makeTempId(), name: trimmed };
    setParticipants((prev) => {
      const updated = [...prev, next];
      if (updated.length === 1) {
        setMyTempId(next.tempId);
      }
      return updated;
    });
    setParticipantInput('');
    setCreateError(null);
  };

  const handleRemoveParticipant = (tempId: string) => {
    setParticipants((prev) => {
      const updated = prev.filter((p) => p.tempId !== tempId);
      if (myTempId === tempId) {
        setMyTempId(updated[0]?.tempId ?? null);
      }
      return updated;
    });
  };

  const resetCreateForm = () => {
    setGroupName('');
    setBaseCurrency('USD');
    setCurrencyPickerOpen(false);
    setCustomCurrencyMode(false);
    setCustomCurrency('');
    setParticipantInput('');
    setParticipants([]);
    setMyTempId(null);
    setCreateError(null);
  };

  const handleOpenCreate = () => {
    setCreateError(null);
    setCreateOpen(true);
  };

  const handleCreateSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (creating) return;

    const trimmedName = groupName.trim();
    if (!trimmedName) {
      setCreateError('Escribí un nombre para el grupo.');
      return;
    }

    const rawCurrency = customCurrencyMode ? customCurrency : baseCurrency;
    const parsedCurrency = CurrencyCodeSchema.safeParse(rawCurrency);
    if (!parsedCurrency.success) {
      setCreateError('Elegí una moneda de 3 letras (ej. USD, ARS, BRL).');
      return;
    }

    let finalParticipants = participants;
    let finalMyTempId = myTempId;
    const pendingName = participantInput.trim();
    if (pendingName) {
      const extra: DraftParticipant = { tempId: makeTempId(), name: pendingName };
      finalParticipants = [...participants, extra];
      if (!finalMyTempId) {
        finalMyTempId = extra.tempId;
      }
    }

    if (finalParticipants.length === 0) {
      setCreateError('Agregá al menos una persona para crear el grupo.');
      return;
    }

    setCreateError(null);
    setCreating(true);

    try {
      let exchangeRates: Record<CurrencyCode, number> | undefined;
      try {
        const liveRates = await fetchLiveExchangeRates(parsedCurrency.data, []);
        exchangeRates = liveRates.ratesToBase;
      } catch {
        // Offline o fallo de API: crear el grupo igualmente sin cotizaciones precargadas
      }

      const created = await createGroup({
        name: trimmedName,
        baseCurrency: parsedCurrency.data,
        participants: finalParticipants.map((p) => p.name),
        exchangeRates,
      });

      const chosenIndex = finalMyTempId
        ? finalParticipants.findIndex((p) => p.tempId === finalMyTempId)
        : -1;
      if (chosenIndex >= 0) {
        const chosen = created.participants[chosenIndex];
        if (chosen) {
          setMyParticipantId(created.id, chosen.id);
        }
      }

      setIsNavigatingToCreated(true);
      touchRecentGroup({
        id: created.id,
        name: created.name,
        baseCurrency: created.baseCurrency,
      });

      setCreateOpen(false);
      resetCreateForm();
      if (navigateTimerRef.current !== null) {
        window.clearTimeout(navigateTimerRef.current);
      }
      navigateTimerRef.current = window.setTimeout(() => {
        navigateTimerRef.current = null;
        navigate(`/g/${created.id}`);
      }, 150);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'No pudimos crear el grupo. Intentá de nuevo.';
      setCreateError(message);
    } finally {
      setCreating(false);
    }
  };

  // Evitar flash de 1 frame de HomePage mientras se redirige al último grupo
  if (shouldAutoRedirect) {
    return <div className="min-h-[100dvh] bg-[var(--bg-canvas)]" />;
  }

  // Pantalla cuando falta configurar Firebase
  if (!isFirebaseConfigured) {
    return (
      <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--fg-primary)]">
        <div className="sticky top-0 z-20 bg-gradient-to-b from-[var(--bg-canvas)] via-[var(--bg-canvas)]/95 to-transparent pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
          <div className="mx-auto max-w-md px-3 md:max-w-lg">
            <header className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 text-[var(--fg-primary)] shadow-[0_4px_16px_-4px_rgba(20,20,22,0.07),0_1px_2px_rgba(20,20,22,0.04)] backdrop-blur-md dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
              <div className="flex min-h-[58px] items-center justify-between gap-2 px-3.5 py-1.5">
                <BrandLogo variant="lockup" size="md" />
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="pressable hover-surface flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-secondary)] shadow-[0_1px_2px_rgba(20,20,22,0.04)]"
                  aria-label={resolvedTheme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
                >
                  {resolvedTheme === 'dark' ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
                </button>
              </div>
            </header>
          </div>
        </div>

        <main className="mx-auto max-w-md px-4 py-8 md:max-w-lg md:pt-10">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
              <AlertCircle className="h-5 w-5" />
            </div>
            <h1 className="mt-4 text-xl font-bold tracking-[-0.02em]">
              Falta conectar Firebase
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--fg-secondary)]">
              Para crear y compartir grupos, configurá estas 4 variables en tu archivo{' '}
              <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-xs font-semibold text-[var(--fg-primary)]">
                .env.local
              </code>{' '}
              y reiniciá la app.
            </p>
            <ul className="mt-4 space-y-2">
              {REQUIRED_ENV_VARS.map((key) => (
                <li
                  key={key}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 font-mono text-xs text-[var(--fg-primary)]"
                >
                  {key}
                </li>
              ))}
            </ul>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--fg-primary)]">
      {/* Header tarjeta flotante redondeada alineada con GroupPage */}
      <div className="sticky top-0 z-20 bg-gradient-to-b from-[var(--bg-canvas)] via-[var(--bg-canvas)]/95 to-transparent pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
        <div className="mx-auto max-w-md px-3 md:max-w-lg">
          <header className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 text-[var(--fg-primary)] shadow-[0_4px_16px_-4px_rgba(20,20,22,0.07),0_1px_2px_rgba(20,20,22,0.04)] backdrop-blur-md dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
            <div className="flex min-h-[58px] items-center justify-between gap-2 px-3.5 py-1.5">
              <h1 className="flex items-center">
                <BrandLogo variant="lockup" size="md" />
              </h1>
              <button
                type="button"
                onClick={toggleTheme}
                className="pressable hover-surface flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-secondary)] shadow-[0_1px_2px_rgba(20,20,22,0.04)]"
                aria-label={resolvedTheme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              >
                {resolvedTheme === 'dark' ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
              </button>
            </div>
          </header>
        </div>
      </div>

      <main className="mx-auto max-w-md space-y-5 px-4 pt-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))] md:max-w-lg md:pt-8">
        {recentGroups.length === 0 && (
          <section
            aria-label="Presentación"
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[0_1px_2px_rgba(20,20,22,0.04)]"
          >
            <h2 className="text-xl font-extrabold leading-snug tracking-[-0.025em] text-[var(--fg-primary)]">
              Cuentas claras en cada viaje o juntada.
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--fg-secondary)]">
              Cada moneda por separado, sin registrarse y con un link para compartir.
            </p>
            <button
              type="button"
              onClick={handleOpenCreate}
              className="pressable mt-4 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--brand-accent)] px-4 text-sm font-bold text-[var(--brand-accent-fg)] shadow-[0_8px_20px_rgba(24,27,32,0.16)] hover:bg-[var(--brand-accent-hover)] dark:shadow-[0_6px_16px_rgba(0,0,0,0.42)]"
            >
              <Plus className="h-5 w-5 stroke-[2.5]" />
              Crear grupo nuevo
            </button>
          </section>
        )}

        {/* Grupos recientes primero si existen */}
        {recentGroups.length > 0 && (
          <section>
            <div className="mb-2 flex items-center justify-between px-1">
              <h2 className="text-xs font-bold uppercase tracking-[0.05em] text-[var(--fg-secondary)]">
                Recientes
              </h2>
              <button
                type="button"
                aria-pressed={editingRecents}
                onClick={() => setEditingRecents((prev) => !prev)}
                className="pressable min-h-[44px] rounded-lg px-2 text-xs font-semibold text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
              >
                {editingRecents ? 'Listo' : 'Administrar'}
              </button>
            </div>
            <ul className="space-y-2">
              {recentGroups.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                >
                  <button
                    type="button"
                    onClick={() => navigate(`/g/${item.id}`)}
                    className="hover-surface flex min-h-[62px] min-w-0 flex-1 items-center gap-3 px-3.5 py-2.5 text-left transition-colors duration-150 active:bg-[var(--bg-subtle)]"
                  >
                    <GroupIconBadge name={item.name} id={item.id} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[var(--fg-primary)]">
                        {item.name}
                      </p>
                      <p className="mt-0.5 text-xs font-medium text-[var(--fg-secondary)]">
                        {item.baseCurrency}
                      </p>
                    </div>
                    {!editingRecents && (
                      <ChevronRight className="h-4.5 w-4.5 shrink-0 text-[var(--fg-muted)]" />
                    )}
                  </button>
                  {editingRecents && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setGroupToRemove(item);
                      }}
                      className="pressable mr-2 min-h-[44px] shrink-0 rounded-xl border border-[var(--now-border)] bg-[var(--now-bg)] px-3 text-xs font-bold text-[var(--now-fg)]"
                    >
                      Quitar
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Acción principal: crear grupo (cuando ya hay recientes arriba) */}
        {recentGroups.length > 0 && (
          <button
            type="button"
            onClick={handleOpenCreate}
            className="pressable flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--brand-accent)] px-4 text-sm font-bold text-[var(--brand-accent-fg)] shadow-[0_8px_20px_rgba(24,27,32,0.16)] hover:bg-[var(--brand-accent-hover)] dark:shadow-[0_6px_16px_rgba(0,0,0,0.42)]"
          >
            <Plus className="h-5 w-5 stroke-[2.5]" />
            Crear grupo nuevo
          </button>
        )}

        {/* Unirme con código o link */}
        <form
          onSubmit={handleJoinSubmit}
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
        >
          <label
            htmlFor="join-group-input"
            className="block text-xs font-bold uppercase tracking-[0.05em] text-[var(--fg-secondary)]"
          >
            Unirme con código o link
          </label>
          <div className="mt-2.5 flex gap-2">
            <input
              id="join-group-input"
              type="text"
              value={joinInput}
              onChange={(e) => {
                setJoinInput(e.target.value);
                if (joinError) setJoinError(null);
              }}
              placeholder="Pegá el link o código"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              className="min-h-[46px] min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-base text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)]"
            />
            <button
              type="submit"
              className="pressable flex min-h-[46px] min-w-[46px] shrink-0 items-center justify-center rounded-xl bg-[var(--action-bg)] px-3.5 text-sm font-bold text-[var(--action-fg)]"
              aria-label="Entrar al grupo"
            >
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>
          {joinError && (
            <p className="mt-2 text-xs font-medium text-[var(--now-fg)]" role="alert">
              {joinError}
            </p>
          )}
        </form>

        {/* Acceso rápido a grupo de prueba con datos realistas */}
        <button
          type="button"
          onClick={() => navigate('/demo')}
          className="pressable hover-surface flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-sm font-bold text-[var(--fg-primary)] shadow-[0_1px_2px_rgba(20,20,22,0.04)]"
        >
          <span>Probar con grupo de ejemplo</span>
          <ArrowRight className="h-4 w-4 text-[var(--fg-secondary)]" aria-hidden="true" />
        </button>
      </main>

      {/* Confirmación para quitar de recientes (evita borrados accidentales) */}
      <ConfirmDialog
        open={groupToRemove !== null}
        title="¿Quitar de tu lista?"
        description={
          groupToRemove ? (
            <>
              <strong>{groupToRemove.name}</strong> solo se oculta de tus recientes en este dispositivo. El grupo y sus gastos siguen existiendo si volvés a abrir el link.
            </>
          ) : null
        }
        confirmLabel="Quitar de recientes"
        destructive
        onCancel={() => setGroupToRemove(null)}
        onConfirm={() => {
          if (groupToRemove) {
            removeRecentGroup(groupToRemove.id);
          }
          setGroupToRemove(null);
        }}
      />

      {/* Sheet de creación de grupo */}
      <BottomSheet
        open={createOpen}
        onClose={() => {
          if (!creating) setCreateOpen(false);
        }}
        title="Crear grupo"
        footer={
          <button
            type="submit"
            form="create-group-form"
            disabled={creating}
            className="pressable flex min-h-[50px] w-full items-center justify-center rounded-2xl bg-[var(--action-bg)] px-4 text-sm font-bold text-[var(--action-fg)] disabled:opacity-50"
          >
            {creating ? 'Creando grupo…' : 'Crear y entrar'}
          </button>
        }
      >
        <form id="create-group-form" onSubmit={handleCreateSubmit} className="space-y-5">
          {/* Nombre */}
          <div>
            <label
              htmlFor="new-group-name"
              className="block text-sm font-bold text-[var(--fg-primary)]"
            >
              Nombre del grupo
            </label>
            <input
              id="new-group-name"
              type="text"
              value={groupName}
              onChange={(e) => {
                setGroupName(e.target.value);
                if (createError) setCreateError(null);
              }}
              placeholder="Ej. Viaje a Bariloche"
              maxLength={100}
              className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-base text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)]"
            />
          </div>

          {/* Participantes iniciales */}
          <div>
            <label
              htmlFor="new-participant-input"
              className="block text-sm font-bold text-[var(--fg-primary)]"
            >
              ¿Quiénes participan?
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                id="new-participant-input"
                type="text"
                value={participantInput}
                onChange={(e) => {
                  setParticipantInput(e.target.value);
                  if (createError) setCreateError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddParticipant();
                  }
                }}
                placeholder="Nombre (Enter para sumar)"
                maxLength={60}
                className="min-h-[46px] min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-base text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)]"
              />
              <button
                type="button"
                onClick={handleAddParticipant}
                className="pressable hover-surface flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-primary)]"
                aria-label="Agregar participante"
              >
                <Plus className="h-5 w-5" />
              </button>
            </div>

            {participants.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {participants.map((p) => (
                  <span
                    key={p.tempId}
                    className="animate-chip-in inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] pl-2 pr-0 text-sm font-semibold text-[var(--fg-primary)]"
                  >
                    <ParticipantAvatar name={p.name} id={p.tempId} size="xs" />
                    <span>{p.name}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveParticipant(p.tempId)}
                      className="pressable flex h-11 w-11 items-center justify-center rounded-full text-[var(--fg-secondary)] hover:bg-[var(--bg-surface)]"
                      aria-label={`Quitar a ${p.name}`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* Selección rápida de identidad */}
            <Collapsible open={participants.length > 0}>
              <div className="pt-3.5">
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                  <span className="block text-xs font-bold uppercase tracking-[0.04em] text-[var(--fg-secondary)]">
                    ¿Cuál sos vos? (opcional)
                  </span>
                  <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-0.5">
                    {participants.map((p) => {
                      const selected = myTempId === p.tempId;
                      return (
                        <button
                          key={p.tempId}
                          type="button"
                          onClick={() => setMyTempId(selected ? null : p.tempId)}
                          aria-pressed={selected}
                          className={`pressable min-h-[44px] shrink-0 rounded-xl border px-3.5 text-xs font-bold ${
                            selected
                              ? 'border-[var(--action-bg)] bg-[var(--action-bg)] text-[var(--action-fg)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-primary)]'
                          }`}
                        >
                          {p.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </Collapsible>
          </div>

          {/* Moneda base (chip compacto preseleccionado) */}
          <div>
            <button
              type="button"
              onClick={() => setCurrencyPickerOpen((prev) => !prev)}
              aria-expanded={currencyPickerOpen}
              className="pressable hover-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-xs font-bold text-[var(--fg-primary)]"
            >
              <span>
                Moneda: {customCurrencyMode ? (customCurrency || 'Otra') : baseCurrency}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-[var(--fg-muted)] transition-transform duration-200 ${
                  currencyPickerOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            <Collapsible open={currencyPickerOpen}>
              <div className="pt-2.5">
                <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                  {FREQUENT_CURRENCIES.map((cur) => {
                    const selected = !customCurrencyMode && baseCurrency === cur.code;
                    return (
                      <button
                        key={cur.code}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setCustomCurrencyMode(false);
                          setBaseCurrency(cur.code);
                          setCurrencyPickerOpen(false);
                          if (createError) setCreateError(null);
                        }}
                        className={`pressable flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border px-3.5 text-sm font-bold ${
                          selected
                            ? 'border-[var(--action-bg)] bg-[var(--action-bg)] text-[var(--action-fg)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-primary)]'
                        }`}
                      >
                        <span>{cur.code}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={customCurrencyMode}
                    onClick={() => {
                      setCustomCurrencyMode(true);
                      if (createError) setCreateError(null);
                    }}
                    className={`pressable flex min-h-[44px] shrink-0 items-center rounded-xl border px-3.5 text-sm font-bold ${
                      customCurrencyMode
                        ? 'border-[var(--action-bg)] bg-[var(--action-bg)] text-[var(--action-fg)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-primary)]'
                    }`}
                  >
                    Otra
                  </button>
                </div>
                <Collapsible open={customCurrencyMode}>
                  <div className="pt-2">
                    <input
                      type="text"
                      value={customCurrency}
                      onChange={(e) => {
                        setCustomCurrency(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3));
                        if (createError) setCreateError(null);
                      }}
                      placeholder="Código de 3 letras (ej. GBP, PEN)"
                      maxLength={3}
                      autoCapitalize="characters"
                      className="min-h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-base uppercase text-[var(--fg-primary)] placeholder:normal-case placeholder:text-[var(--fg-muted)]"
                    />
                  </div>
                </Collapsible>
              </div>
            </Collapsible>
          </div>

          {createError && (
            <p className="text-sm font-medium text-[var(--now-fg)]" role="alert">
              {createError}
            </p>
          )}
        </form>
      </BottomSheet>
    </div>
  );
}
