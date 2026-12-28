import { useState, type FormEvent } from 'react';
import { ChevronRight, UserPlus } from 'lucide-react';
import type { Group, Participant } from '../../types/domain';
import { ParticipantAvatar } from '../ui/ParticipantAvatar';

interface IdentityPickerProps {
  group: Group;
  onSelect: (participantId: string) => void;
  onAddParticipant?: (name: string) => Promise<Participant>;
}

export function IdentityPicker({ group, onSelect, onAddParticipant }: IdentityPickerProps) {
  const activeParticipants = group.participants.filter((p) => p.active);
  const candidates = activeParticipants.length > 0 ? activeParticipants : group.participants;

  const [joiningSelf, setJoiningSelf] = useState(false);
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      onSelect(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No pudimos agregarte al grupo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--fg-primary)]">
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
                onClick={() => onSelect(participant.id)}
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
            {!joiningSelf ? (
              <button
                type="button"
                onClick={() => setJoiningSelf(true)}
                className="pressable hover-surface flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-bold text-[var(--fg-primary)]"
              >
                <UserPlus className="h-4.5 w-4.5 text-[var(--fg-secondary)]" />
                No estoy en la lista · Sumarme
              </button>
            ) : (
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
            )}
          </div>
        )}
      </main>
    </div>
  );
}
