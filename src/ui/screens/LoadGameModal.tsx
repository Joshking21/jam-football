// Implements SPEC §11.23, §20.1–20.4 Save & Load Game Modal
import React, { useEffect, useState, useRef } from 'react';
import { useStore } from '@/state/store';
import { GameState } from '@/core/types';
import {
  SaveMeta,
  SaveSlotKey,
  listAllSaves,
  loadGame,
  saveGame,
  deleteSaveSlot,
  exportSaveToFile,
  importSaveFromFile,
  parseSaveFile,
  buildSaveMeta,
  formatSaveDate,
  getSaveSlotLabel,
} from '@/state/saves';
import { applyClubTheme } from '@/config/clubThemes';
import { ConfirmPanel } from '@/ui/components/ConfirmPanel';
import { FolderOpen, Download, Upload, Trash2, Save, Play, X } from 'lucide-react';

type ManualSlotKey = Exclude<SaveSlotKey, 'autosave'>;

const SLOTS: { key: SaveSlotKey; label: string }[] = [
  { key: 'autosave', label: 'Autosave' },
  { key: 'slot-1', label: 'Save Slot 1' },
  { key: 'slot-2', label: 'Save Slot 2' },
  { key: 'slot-3', label: 'Save Slot 3' },
];

const MANUAL_SLOTS: { key: ManualSlotKey; label: string }[] = [
  { key: 'slot-1', label: 'Save Slot 1' },
  { key: 'slot-2', label: 'Save Slot 2' },
  { key: 'slot-3', label: 'Save Slot 3' },
];

type PendingConfirm =
  | { kind: 'delete'; slot: SaveSlotKey; label: string; meta: SaveMeta }
  | { kind: 'overwrite'; slot: ManualSlotKey; label: string; existing: SaveMeta }
  | { kind: 'load'; slot: SaveSlotKey; label: string; meta: SaveMeta }
  | { kind: 'import'; file: File; incoming: SaveMeta; targetSlot: ManualSlotKey };

const SlotMetaCard: React.FC<{ heading?: string; meta: SaveMeta; tone?: 'default' | 'danger' }> = ({
  heading,
  meta,
  tone = 'default',
}) => (
  <div
    style={{
      padding: '10px 12px',
      borderRadius: '6px',
      backgroundColor: tone === 'danger' ? 'rgba(229, 62, 62, 0.08)' : '#0B111F',
      border: `1px solid ${tone === 'danger' ? 'rgba(229, 62, 62, 0.35)' : '#1E293B'}`,
      marginTop: '8px',
    }}
  >
    {heading && (
      <div
        style={{
          fontSize: '11px',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          color: tone === 'danger' ? '#FEB2B2' : '#8E9AA8',
          marginBottom: '4px',
        }}
      >
        {heading}
      </div>
    )}
    <div style={{ color: '#F3F6FB', fontWeight: 600, fontSize: '14px' }}>
      {meta.clubName} · MD {meta.matchday}
    </div>
    <div style={{ color: '#8E9AA8', fontSize: '12px', marginTop: '2px' }}>
      Manager {meta.managerName} · {formatSaveDate(meta.savedAt)}
    </div>
  </div>
);

export const LoadGameModal: React.FC = () => {
  const isLoadGameOpen = useStore((state) => state.isLoadGameOpen);
  const closeLoadGame = useStore((state) => state.closeLoadGame);
  const gameState = useStore((state) => state.gameState);
  const setGameState = useStore((state) => state.setGameState);
  const setScreen = useStore((state) => state.setScreen);
  const showToast = useStore((state) => state.showToast);
  const checkAutosave = useStore((state) => state.checkAutosave);

  const [saves, setSaves] = useState<Record<string, SaveMeta>>({});
  const [loadingSlot, setLoadingSlot] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const lastSyncedRef = useRef<{ slot: SaveSlotKey; state: GameState } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const refreshSaves = async () => {
    const list = await listAllSaves();
    const map: Record<string, SaveMeta> = {};
    for (const item of list) {
      map[item.slot] = item.meta;
    }
    setSaves(map);
  };

  useEffect(() => {
    if (isLoadGameOpen) {
      refreshSaves();
    } else {
      setPendingConfirm(null);
    }
  }, [isLoadGameOpen]);

  useEffect(() => {
    if (!isLoadGameOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !pendingConfirm) {
        closeLoadGame();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isLoadGameOpen, closeLoadGame, pendingConfirm]);

  if (!isLoadGameOpen) return null;

  const executeLoad = async (slot: SaveSlotKey) => {
    const label = getSaveSlotLabel(slot);
    setLoadingSlot(slot);
    try {
      const loaded = await loadGame(slot);
      if (loaded) {
        lastSyncedRef.current = { slot, state: loaded };
        setGameState(loaded);
        applyClubTheme(loaded.userClubId);
        showToast(`Loaded ${saves[slot]?.clubName ?? label}.`, 'success');
        setPendingConfirm(null);
        closeLoadGame();
        setScreen(
          loaded.phase === 'Preseason' ? 'hub' : loaded.phase === 'PreMatch' ? 'preMatch' : 'hub',
        );
        if (loaded.lastLocation) {
          window.dispatchEvent(
            new CustomEvent('club3d:restore-location', { detail: loaded.lastLocation }),
          );
        }
      } else {
        throw new Error(`Could not load ${label}.`);
      }
    } finally {
      setLoadingSlot(null);
    }
  };

  const handleLoad = async (slot: SaveSlotKey) => {
    const meta = saves[slot];
    const label = getSaveSlotLabel(slot);
    const isCurrentUnchanged =
      lastSyncedRef.current?.slot === slot &&
      lastSyncedRef.current?.state === gameState &&
      meta?.matchday === gameState?.matchday &&
      meta?.clubId === gameState?.userClubId;

    if (gameState && meta && !isCurrentUnchanged) {
      setPendingConfirm({ kind: 'load', slot, label, meta });
      return;
    }

    try {
      await executeLoad(slot);
    } catch (err: any) {
      showToast(err?.message || 'Error loading save.', 'error');
    }
  };

  const executeSave = async (slot: ManualSlotKey) => {
    if (!gameState) return;
    const label = getSaveSlotLabel(slot);
    await saveGame(slot, gameState);
    lastSyncedRef.current = { slot, state: gameState };
    showToast(`Saved to ${label}.`, 'success');
    setPendingConfirm(null);
    await refreshSaves();
  };

  const handleSaveToSlot = async (slot: ManualSlotKey) => {
    if (!gameState) return;
    const existing = saves[slot];
    const label = getSaveSlotLabel(slot);
    if (existing) {
      setPendingConfirm({ kind: 'overwrite', slot, label, existing });
      return;
    }
    try {
      await executeSave(slot);
    } catch {
      showToast('Failed to save game.', 'error');
    }
  };

  const handleDelete = (slot: SaveSlotKey) => {
    const meta = saves[slot];
    if (!meta) return;
    setPendingConfirm({ kind: 'delete', slot, label: getSaveSlotLabel(slot), meta });
  };

  const handleExport = async (slot: string) => {
    const success = await exportSaveToFile(slot);
    if (success) {
      showToast('Save exported to file.', 'success');
    } else {
      showToast('Export failed.', 'error');
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;

    const parsed = await parseSaveFile(file);
    if (!parsed.success || !parsed.meta) {
      showToast(parsed.message, 'error');
      return;
    }

    setPendingConfirm({
      kind: 'import',
      file,
      incoming: parsed.meta,
      targetSlot: 'slot-1',
    });
  };

  const renderConfirmPanel = () => {
    if (!pendingConfirm) return null;

    if (pendingConfirm.kind === 'delete') {
      const { slot, label, meta } = pendingConfirm;
      return (
        <ConfirmPanel
          open
          tone="danger"
          title={`Delete ${label}?`}
          confirmLabel="Delete save"
          cancelLabel="Keep it"
          body={
            <div>
              <div>This permanently removes {label} from this browser.</div>
              <SlotMetaCard heading="Save to delete" meta={meta} tone="danger" />
            </div>
          }
          onCancel={() => setPendingConfirm(null)}
          onConfirm={async () => {
            await deleteSaveSlot(slot);
            if (lastSyncedRef.current?.slot === slot) {
              lastSyncedRef.current = null;
            }
            if (slot === 'autosave') {
              await checkAutosave();
            }
            showToast(`Deleted ${label}.`, 'info');
            setPendingConfirm(null);
            await refreshSaves();
          }}
        />
      );
    }

    if (pendingConfirm.kind === 'overwrite') {
      const { slot, label, existing } = pendingConfirm;
      const incomingMeta = gameState ? buildSaveMeta(gameState) : null;
      return (
        <ConfirmPanel
          open
          tone="danger"
          title={`Overwrite ${label}?`}
          confirmLabel="Overwrite save"
          cancelLabel="Keep it"
          body={
            <div>
              <div>Saving here replaces the career currently stored in {label}.</div>
              <SlotMetaCard heading={`Currently in ${label}`} meta={existing} tone="danger" />
              {incomingMeta && (
                <SlotMetaCard heading="Replacing with" meta={incomingMeta} tone="default" />
              )}
            </div>
          }
          onCancel={() => setPendingConfirm(null)}
          onConfirm={async () => {
            await executeSave(slot);
          }}
        />
      );
    }

    if (pendingConfirm.kind === 'load') {
      const { slot, label, meta } = pendingConfirm;
      return (
        <ConfirmPanel
          open
          tone="neutral"
          title={`Load ${meta.clubName}, MD ${meta.matchday}?`}
          confirmLabel="Load save"
          cancelLabel="Keep it"
          body={
            <div>
              <div>Anything since your last save is lost.</div>
              <SlotMetaCard heading={label} meta={meta} tone="default" />
            </div>
          }
          onCancel={() => setPendingConfirm(null)}
          onConfirm={async () => {
            await executeLoad(slot);
          }}
        />
      );
    }

    // Import confirmation with target slot picker
    const { file, incoming, targetSlot } = pendingConfirm;
    const chosenLabel = getSaveSlotLabel(targetSlot);
    const existingTarget = saves[targetSlot];

    return (
      <ConfirmPanel
        open
        tone={existingTarget ? 'danger' : 'neutral'}
        title={existingTarget ? `Overwrite ${chosenLabel}?` : 'Import save file'}
        confirmLabel={existingTarget ? 'Overwrite & import' : 'Import save'}
        cancelLabel="Keep it"
        body={
          <div>
            <div>Pick a slot for this imported career:</div>
            <SlotMetaCard heading="Incoming save" meta={incoming} tone="default" />

            <div
              role="radiogroup"
              aria-label="Target save slot"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                marginTop: '12px',
              }}
            >
              {MANUAL_SLOTS.map((s) => {
                const slotMeta = saves[s.key];
                const selected = targetSlot === s.key;
                return (
                  <button
                    key={s.key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-testid={`import-slot-${s.key}`}
                    onClick={() =>
                      setPendingConfirm({
                        kind: 'import',
                        file,
                        incoming,
                        targetSlot: s.key,
                      })
                    }
                    style={{
                      textAlign: 'left',
                      padding: '9px 12px',
                      borderRadius: '6px',
                      backgroundColor: selected ? 'rgba(0, 229, 143, 0.12)' : '#0B111F',
                      border: `1px solid ${selected ? '#00E58F' : '#1E293B'}`,
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '2px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                      }}
                    >
                      <span
                        style={{
                          fontFamily: 'var(--font-head, "Barlow Condensed", sans-serif)',
                          fontSize: '15px',
                          fontWeight: 700,
                          letterSpacing: '0.04em',
                          color: '#F3F6FB',
                        }}
                      >
                        {s.label}
                      </span>
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 600,
                          color: slotMeta ? '#FEB2B2' : '#00E58F',
                        }}
                      >
                        {slotMeta ? 'Filled' : 'Empty'}
                      </span>
                    </div>
                    <div style={{ fontSize: '12px', color: '#8E9AA8' }}>
                      {slotMeta
                        ? `${slotMeta.clubName} · MD ${slotMeta.matchday} · Manager ${slotMeta.managerName} · ${formatSaveDate(slotMeta.savedAt)}`
                        : 'Empty slot'}
                    </div>
                  </button>
                );
              })}
            </div>

            {existingTarget && (
              <div style={{ color: '#FEB2B2', fontSize: '12px', marginTop: '10px' }}>
                Importing into {chosenLabel} overwrites {existingTarget.clubName}, MD{' '}
                {existingTarget.matchday}.
              </div>
            )}
            {gameState && (
              <div style={{ color: '#8E9AA8', fontSize: '12px', marginTop: '6px' }}>
                This also loads the imported career; anything since your last save is lost.
              </div>
            )}
          </div>
        }
        onCancel={() => setPendingConfirm(null)}
        onConfirm={async () => {
          const res = await importSaveFromFile(file, targetSlot);
          if (!res.success || !res.state) {
            throw new Error(res.message);
          }
          lastSyncedRef.current = { slot: targetSlot, state: res.state };
          showToast(res.message, 'success');
          setGameState(res.state);
          applyClubTheme(res.state.userClubId);
          setPendingConfirm(null);
          await refreshSaves();
          closeLoadGame();
          setScreen(
            res.state.phase === 'Preseason'
              ? 'hub'
              : res.state.phase === 'PreMatch'
                ? 'preMatch'
                : 'hub',
          );
          if (res.state.lastLocation) {
            window.dispatchEvent(
              new CustomEvent('club3d:restore-location', { detail: res.state.lastLocation }),
            );
          }
        }}
      />
    );
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(7, 12, 24, 0.85)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
        userSelect: 'none',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !pendingConfirm) closeLoadGame();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Career Saves and Load"
        style={{
          width: '100%',
          maxWidth: '680px',
          maxHeight: '90vh',
          background: '#0D1424',
          border: '1px solid #1E293B',
          borderRadius: '12px',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.8)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '20px 24px',
            borderBottom: '1px solid #1E293B',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#0A0F1D',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <FolderOpen size={24} color="#00E58F" />
            <h2
              style={{
                margin: 0,
                fontFamily: 'Barlow Condensed, sans-serif',
                fontSize: '24px',
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: '#F3F6FB',
              }}
            >
              Career Saves & Load
            </h2>
          </div>
          <button
            onClick={closeLoadGame}
            aria-label="Close saves modal"
            style={{
              background: 'transparent',
              border: 'none',
              color: '#8E9AA8',
              cursor: 'pointer',
              padding: '6px',
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Slot List */}
        <div
          style={{
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
            overflowY: 'auto',
          }}
        >
          {SLOTS.map((s) => {
            const meta = saves[s.key];
            const isPopulated = Boolean(meta);
            return (
              <div
                key={s.key}
                data-testid={`save-row-${s.key}`}
                style={{
                  background: isPopulated ? '#141D30' : '#0B111F',
                  border: isPopulated ? '1px solid #283750' : '1px dashed #1E293B',
                  borderRadius: '8px',
                  padding: '16px 20px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span
                      style={{
                        fontFamily: 'Barlow Condensed, sans-serif',
                        fontSize: '18px',
                        fontWeight: 700,
                        color: s.key === 'autosave' ? '#F2B705' : '#F3F6FB',
                        letterSpacing: '0.04em',
                      }}
                    >
                      {s.label}
                    </span>
                    {meta && (
                      <span
                        style={{
                          fontSize: '11px',
                          color: '#00E58F',
                          background: 'rgba(0, 229, 143, 0.12)',
                          padding: '2px 8px',
                          borderRadius: '10px',
                          fontWeight: 600,
                        }}
                      >
                        MD {meta.matchday}
                      </span>
                    )}
                  </div>
                  {meta ? (
                    <div
                      style={{
                        color: '#8E9AA8',
                        fontSize: '13px',
                        marginTop: '4px',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      <strong style={{ color: '#D6E0EC' }}>{meta.clubName}</strong> · Manager{' '}
                      {meta.managerName} · {formatSaveDate(meta.savedAt)}
                    </div>
                  ) : (
                    <div style={{ color: '#56667A', fontSize: '13px', marginTop: '4px' }}>
                      Empty Save Slot
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                  {isPopulated && (
                    <button
                      onClick={() => handleLoad(s.key)}
                      disabled={loadingSlot === s.key}
                      style={{
                        padding: '8px 14px',
                        background: '#00E58F',
                        color: '#070C18',
                        fontWeight: 700,
                        fontFamily: 'Barlow Condensed, sans-serif',
                        fontSize: '14px',
                        letterSpacing: '0.04em',
                        border: 'none',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <Play size={14} />
                      LOAD
                    </button>
                  )}

                  {gameState && s.key !== 'autosave' && (
                    <button
                      onClick={() => handleSaveToSlot(s.key as ManualSlotKey)}
                      style={{
                        padding: '8px 12px',
                        background: '#1E293B',
                        color: '#D6E0EC',
                        fontFamily: 'Barlow Condensed, sans-serif',
                        fontSize: '14px',
                        fontWeight: 600,
                        border: '1px solid #334155',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <Save size={14} />
                      SAVE
                    </button>
                  )}

                  {isPopulated && (
                    <>
                      <button
                        title="Export JSON"
                        aria-label={`Export ${s.label}`}
                        onClick={() => handleExport(s.key)}
                        style={{
                          padding: '8px',
                          background: 'transparent',
                          color: '#8E9AA8',
                          border: '1px solid #1E293B',
                          borderRadius: '4px',
                          cursor: 'pointer',
                        }}
                      >
                        <Download size={15} />
                      </button>
                      {s.key !== 'autosave' && (
                        <button
                          title={`Delete ${s.label}`}
                          aria-label={`Delete ${s.label}`}
                          onClick={() => handleDelete(s.key)}
                          style={{
                            padding: '8px',
                            background: 'transparent',
                            color: '#E53E3E',
                            border: '1px solid #1E293B',
                            borderRadius: '4px',
                            cursor: 'pointer',
                          }}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer with File Import */}
        <div
          style={{
            padding: '16px 24px',
            borderTop: '1px solid #1E293B',
            background: '#0A0F1D',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ color: '#8E9AA8', fontSize: '12px' }}>
            All saves stored locally via IndexedDB with offline backup.
          </div>
          <div>
            <input
              type="file"
              accept=".json"
              ref={fileInputRef}
              style={{ display: 'none' }}
              onChange={handleFileImport}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              style={{
                padding: '8px 16px',
                background: '#1E293B',
                color: '#F3F6FB',
                border: '1px solid #334155',
                borderRadius: '6px',
                fontFamily: 'Barlow Condensed, sans-serif',
                fontSize: '14px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <Upload size={14} />
              IMPORT JSON SAVE
            </button>
          </div>
        </div>
      </div>

      {renderConfirmPanel()}
    </div>
  );
};
