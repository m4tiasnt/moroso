import { useState, type FormEvent } from 'react';
import { ArrowLeft, ChevronRight, UserPlus } from 'lucide-react';
import type { Group, Participant } from '../../types/domain';
import { Collapsible } from '../ui/Collapsible';
import { ParticipantAvatar } from '../ui/ParticipantAvatar';

interface IdentityPickerProps {
  group: Group;
  onSelect: (participantId: string) => void;
  onAddParticipant?: (name: string) => Promise<Participant>;
  onSaveAlias?: (
    participantId: string,
    aliases: { paymentAlias: string; paymentAliasUsd: string }
  ) => Promise<void>;
}

export function IdentityPicker({
  group,
  onSelect,
  onAddParticipant,
  onSaveAlias,
}: IdentityPickerProps) {
  const activeParticipants = group.participants.filter((p) => p.active);
  const candidates = activeParticipants.length > 0 ? activeParticipants : group.participants;

  const [joiningSelf, setJoiningSelf] = useState(false);
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedForAlias, setSelectedForAlias] = useState<Participant | null>(null);
  const [hasNavigated, setHasNavigated] = useState(false);
  const [paymentAlias, setPaymentAlias] = useState('');
  const [paymentAliasUsd, setPaymentAliasUsd] = useState('');
  const [savingAlias, setSavingAlias] = useState(false);
  const [aliasError, setAliasError] = useState<string | null>(null);

  const handlePickParticipant = (participant: Participant) => {
    const hasAlias = Boolean(
      participant.paymentAlias?.trim() || participant.paymentAliasUsd?.trim()
    );
    if (onSaveAlias && !hasAlias) {
      setHasNavigated(true);
      setSelectedForAlias(participant);
      setPaymentAlias('');
      setPaymentAliasUsd('');
      setAliasError(null);
      return;
    }
    onSelect(participant.id);
  };

  const handleSelfJoin = async (event: FormEvent) => {
    event.preventDefault();
    if (!onAddParticipant || saving) return;
    const trimmed = newName.trim();
    if (!trimmed) {
      setError('Escribí tu nombre.');
      return;
    }
    if (trimmed.length > 60) {
      setError('Máximo 60 caracteres.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const created = await onAddParticipant(trimmed);
      handlePickParticipant(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No pudimos agregarte al grupo.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAlias = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedForAlias || !onSaveAlias || savingAlias) return;

    const trimmedLocal = paymentAlias.trim();
    const trimmedUsd = paymentAliasUsd.trim();
    if (!trimmedLocal && !trimmedUsd) return;

    setSavingAlias(true);
    setAliasError(null);
    try {
      await onSaveAlias(selectedForAlias.id, {
        paymentAlias: trimmedLocal,
        paymentAliasUsd: trimmedUsd,
      });
      onSelect(selectedForAlias.id);
    } catch (err) {
      setAliasError(
        err instanceof Error ? err.message : 'No pudimos guardar tu alias. Probá de nuevo.'
      );
    } finally {
      setSavingAlias(false);
    }
  };

  if (selectedForAlias) {
    const hasAnyAliasInput = Boolean(paymentAlias.trim() || paymentAliasUsd.trim());

    return (
      <div className="min-h-dvh overflow-x-hidden bg-[var(--bg-canvas)] text-[var(--fg-primary)]">
        <div key="alias-step" className="animate-view-from-right">
        <div className="rounded-b-[24px] bg-[var(--bg-shell)] px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-6 text-[var(--fg-shell)]">
          <div className="mx-auto max-w-md">
            <button
              type="button"
              onClick={() => {
                setSelectedForAlias(null);
                setPaymentAlias('');
                setPaymentAliasUsd('');
                setAliasError(null);
              }}
              disabled={savingAlias}
              className="pressable -ml-2 mb-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-[var(--fg-shell-muted)] transition-colors hover:text-white disabled:opacity-50"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Elegir otra persona</span>
            </button>
            <h1 className="text-2xl font-extrabold tracking-[-0.025em] text-white">
              ¡Hola, {selectedForAlias.name}!
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--fg-shell-muted)]">
              Cargá tu alias o CBU para que te paguen en un toque (opcional).
            </p>
          </div>
        </div>

        <main className="mx-auto max-w-md px-4 pt-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))]">
          <form
            onSubmit={handleSaveAlias}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
          >
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="onboarding-alias-local"
                  className="block text-xs font-bold uppercase tracking-[0.05em] text-[var(--fg-secondary)]"
                >
                  Alias o CBU en pesos / local
                </label>
                <input
                  id="onboarding-alias-local"
                  type="text"
                  value={paymentAlias}
                  onChange={(e) => {
                    setPaymentAlias(e.target.value);
                    if (aliasError) setAliasError(null);
                  }}
                  placeholder="Ej. tu.nombre.mp, CBU o Pix"
                  maxLength={120}
                  autoComplete="off"
                  spellCheck={false}
                  className="mt-2 min-h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-base text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)]"
                />
              </div>

              <div>
                <label
                  htmlFor="onboarding-alias-usd"
                  className="block text-xs font-bold uppercase tracking-[0.05em] text-[var(--fg-secondary)]"
                >
                  Alias o CBU en dólares (USD)
                </label>
                <input
                  id="onboarding-alias-usd"
                  type="text"
                  value={paymentAliasUsd}
                  onChange={(e) => {
                    setPaymentAliasUsd(e.target.value);
                    if (aliasError) setAliasError(null);
                  }}
                  placeholder="Ej. tu.nombre.usd"
                  maxLength={120}
                  autoComplete="off"
                  spellCheck={false}
                  className="mt-2 min-h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-base text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)]"
                />
              </div>
            </div>

            {aliasError && (
              <p className="mt-3 text-xs font-medium text-[var(--now-fg)]" role="alert">
                {aliasError}
              </p>
            )}

            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="submit"
                disabled={savingAlias || !hasAnyAliasInput}
                className="pressable min-h-[48px] w-full rounded-xl bg-[var(--action-bg)] px-4 text-sm font-bold text-[var(--action-fg)] disabled:opacity-50"
              >
                {savingAlias ? 'Guardando…' : 'Guardar y entrar'}
              </button>
              <button
                type="button"
                disabled={savingAlias}
                onClick={() => onSelect(selectedForAlias.id)}
                className="pressable hover-surface min-h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-sm font-bold text-[var(--fg-secondary)] disabled:opacity-50"
              >
                Ahora no · Entrar
              </button>
            </div>
          </form>
        </main>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh overflow-x-hidden bg-[var(--bg-canvas)] text-[var(--fg-primary)]">
      <div key="pick-step" className={hasNavigated ? 'animate-view-from-left' : undefined}>
      <div className="rounded-b-[24px] bg-[var(--bg-shell)] px-4 pt-[calc(1.75rem+env(safe-area-inset-top))] pb-6 text-[var(--fg-shell)]">
        <div className="mx-auto max-w-md">
          <h1 className="text-2xl font-extrabold tracking-[-0.025em] text-white">
            ¿Quién sos en {group.name}?
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--fg-shell-muted)]">
            Elegí tu nombre para ver tus saldos y cargar gastos rápido.
          </p>
        </div>
      </div>

      <main className="mx-auto max-w-md px-4 pt-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))]">
        <ul className="space-y-2">
          {candidates.map((participant) => (
            <li key={participant.id}>
              <button
                type="button"
                onClick={() => handlePickParticipant(participant)}
                className="pressable hover-surface flex min-h-[58px] w-full items-center gap-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-left"
              >
                <ParticipantAvatar name={participant.name} id={participant.id} size="md" />
                <span className="min-w-0 flex-1 truncate text-base font-bold text-[var(--fg-primary)]">
                  {participant.name}
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-[var(--fg-muted)]" />
              </button>
            </li>
          ))}
        </ul>

        {onAddParticipant && (
          <div className="mt-5">
            <Collapsible open={!joiningSelf}>
              <button
                type="button"
                onClick={() => setJoiningSelf(true)}
                className="pressable hover-surface flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-bold text-[var(--fg-primary)]"
              >
                <UserPlus className="h-4.5 w-4.5 text-[var(--fg-secondary)]" />
                No estoy en la lista · Sumarme
              </button>
            </Collapsible>

            <Collapsible open={joiningSelf}>
              <form
                onSubmit={handleSelfJoin}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
              >
                <label
                  htmlFor="self-join-name"
                  className="block text-xs font-bold uppercase tracking-[0.05em] text-[var(--fg-secondary)]"
                >
                  Sumarme al grupo
                </label>
                <div className="mt-2.5 flex gap-2">
                  <input
                    id="self-join-name"
                    type="text"
                    value={newName}
                    onChange={(e) => {
                      setNewName(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Tu nombre"
                    maxLength={60}
                    className="min-h-[46px] min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-base text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)]"
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="pressable min-h-[46px] shrink-0 rounded-xl bg-[var(--action-bg)] px-4 text-sm font-bold text-[var(--action-fg)] disabled:opacity-50"
                  >
                    {saving ? 'Entrando…' : 'Entrar'}
                  </button>
                </div>
                {error && (
                  <p className="mt-2 text-xs font-medium text-[var(--now-fg)]" role="alert">
                    {error}
                  </p>
                )}
              </form>
            </Collapsible>
          </div>
        )}
      </main>
      </div>
    </div>
  );
}
