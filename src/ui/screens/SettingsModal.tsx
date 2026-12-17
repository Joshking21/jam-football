// Implements SPEC §11.22 Settings Modal
import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '@/state/store';
import { Modal } from '@/ui/components/Modal';
import { Button } from '@/ui/components/Button';
import { ConfirmPanel } from '@/ui/components/ConfirmPanel';
import { Volume2, Gamepad2, Mouse, Monitor, Eye, Database } from 'lucide-react';
import { ControlsReference } from '@/ui/components/ControlsReference';
import {
  SaveMeta,
  listAllSaves,
  deleteSaveSlot,
  cancelPendingAutosave,
  parseSaveFile,
  importSaveFromFile,
  buildSaveMeta,
  formatSaveDate,
  getSaveSlotLabel,
} from '@/state/saves';
import { applyClubTheme } from '@/config/clubThemes';
import { audioEngine } from '@/audio';
import { formatAutoQualityLabel } from '@/render3d/quality';

type SettingsTab = 'audio' | 'gameplay' | 'controls' | 'graphics' | 'accessibility' | 'data';

const SLOT_ORDER = ['autosave', 'slot-1', 'slot-2', 'slot-3'];

type PendingSettingsConfirm =
  | { kind: 'deleteAll'; filledSlots: Array<{ slot: string; label: string; meta: SaveMeta }> }
  | { kind: 'import'; file: File; incoming: SaveMeta };

export const SettingsModal: React.FC = () => {
  const isSettingsOpen = useStore((state) => state.isSettingsOpen);
  const closeSettings = useStore((state) => state.closeSettings);
  const settings = useStore((state) => state.settings);
  const updateSettings = useStore((state) => state.updateSettings);
  const gameState = useStore((state) => state.gameState);
  const setGameState = useStore((state) => state.setGameState);
  const screen = useStore((state) => state.screen);
  const setScreen = useStore((state) => state.setScreen);
  const setKnocksSetting = useStore((state) => state.setKnocksSetting);
  const showToast = useStore((state) => state.showToast);
  const checkAutosave = useStore((state) => state.checkAutosave);
  const replayTutorial = useStore((state) => state.replayTutorial);

  const [activeTab, setActiveTab] = useState<SettingsTab>('audio');
  const [pendingConfirm, setPendingConfirm] = useState<PendingSettingsConfirm | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isSettingsOpen) {
      setPendingConfirm(null);
    }
  }, [isSettingsOpen]);

  const handleExportSave = () => {
    if (!gameState) {
      showToast('No active game to export.', 'warning');
      return;
    }
    const dataStr =
      'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(gameState, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute(
      'download',
      `touchline-save-${gameState.userClubId}-md${gameState.matchday}.json`,
    );
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    showToast('Save exported successfully.', 'success');
  };

  const executeImport = async (file: File) => {
    const res = await importSaveFromFile(file, 'autosave');
    if (!res.success || !res.state) {
      throw new Error(res.message);
    }
    setGameState(res.state);
    applyClubTheme(res.state.userClubId);
    await checkAutosave();
    showToast('Save imported and loaded.', 'success');
    setPendingConfirm(null);
    closeSettings();
    if (screen === 'title') {
      setScreen(
        res.state.phase === 'Preseason'
          ? 'hub'
          : res.state.phase === 'PreMatch'
            ? 'preMatch'
            : 'hub',
      );
    }
    if (res.state.lastLocation) {
      window.dispatchEvent(
        new CustomEvent('club3d:restore-location', { detail: res.state.lastLocation }),
      );
    }
  };

  const handleImportSave = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;

    const parsed = await parseSaveFile(file);
    if (!parsed.success || !parsed.meta) {
      showToast(parsed.message, 'error');
      return;
    }

    if (gameState) {
      setPendingConfirm({ kind: 'import', file, incoming: parsed.meta });
      return;
    }

    try {
      await executeImport(file);
    } catch (err: any) {
      showToast(err?.message || "That file isn't a Touchline save.", 'error');
    }
  };

  const handleDeleteSaves = async () => {
    const list = await listAllSaves();
    const sorted = [...list].sort((a, b) => {
      const ia = SLOT_ORDER.indexOf(a.slot);
      const ib = SLOT_ORDER.indexOf(b.slot);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
    setPendingConfirm({
      kind: 'deleteAll',
      filledSlots: sorted.map((item) => ({
        slot: item.slot,
        label: getSaveSlotLabel(item.slot),
        meta: item.meta,
      })),
    });
  };

  return (
    <Modal isOpen={isSettingsOpen} onClose={closeSettings} title="Settings" maxWidth={840}>
      <div style={{ display: 'flex', gap: '24px', minHeight: '420px' }}>
        {/* Navigation Tabs */}
        <div
          style={{
            width: '180px',
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            borderRight: '1px solid var(--border)',
            paddingRight: '16px',
            // The tabs stay put while a long tab (Controls & Camera, Gameplay) scrolls.
            position: 'sticky',
            top: 0,
            alignSelf: 'flex-start',
            minHeight: '420px',
          }}
        >
          {[
            { id: 'audio', label: 'Audio', icon: <Volume2 size={16} /> },
            { id: 'gameplay', label: 'Gameplay', icon: <Gamepad2 size={16} /> },
            { id: 'controls', label: 'Controls & Camera', icon: <Mouse size={16} /> },
            { id: 'graphics', label: 'Graphics', icon: <Monitor size={16} /> },
            { id: 'accessibility', label: 'Accessibility', icon: <Eye size={16} /> },
            { id: 'data', label: 'Save Data', icon: <Database size={16} /> },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as SettingsTab)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '10px 14px',
                borderRadius: 'var(--radius-m)',
                background: activeTab === t.id ? 'var(--surface-3)' : 'transparent',
                color: activeTab === t.id ? 'var(--accent)' : 'var(--text-dim)',
                fontWeight: activeTab === t.id ? 600 : 500,
                fontSize: '14px',
                textAlign: 'left',
              }}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab Panels */}
        <div style={{ flex: 1, paddingLeft: '8px' }}>
          {activeTab === 'audio' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <SliderRow
                label="Master Volume"
                value={settings.master}
                onChange={(v) => updateSettings({ master: v })}
              />
              <SliderRow
                label="Music"
                value={settings.music}
                onChange={(v) => updateSettings({ music: v })}
              />
              <SliderRow
                label="Crowd Noise"
                value={settings.crowd}
                onChange={(v) => updateSettings({ crowd: v })}
              />
              <SliderRow
                label="Commentary Volume"
                value={settings.commentary}
                onChange={(v) => updateSettings({ commentary: v })}
              />
              <SliderRow
                label="Sound Effects"
                value={settings.effects}
                onChange={(v) => updateSettings({ effects: v })}
              />
              <ToggleRow
                label="Spoken Commentary Voice"
                sublabel="Subtitles & captions remain active when disabled"
                checked={settings.voice}
                onChange={(checked) => updateSettings({ voice: checked })}
              />
            </div>
          )}

          {activeTab === 'gameplay' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div>
                <label
                  style={{
                    display: 'block',
                    fontWeight: 600,
                    marginBottom: '8px',
                    fontSize: '14px',
                  }}
                >
                  Default Match Playback Speed
                </label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {(['Key highlights', 'Extended', 'Full'] as const).map((s) => (
                    <button
                      key={s}
                      onClick={() => updateSettings({ speed: s })}
                      style={{
                        padding: '8px 16px',
                        borderRadius: 'var(--radius-s)',
                        background: settings.speed === s ? 'var(--accent)' : 'var(--surface-3)',
                        color: settings.speed === s ? 'var(--accent-ink)' : 'var(--text)',
                        fontWeight: 600,
                        fontSize: '13px',
                      }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <ToggleRow
                label="Auto-continue after highlights"
                sublabel="Do not pause the clock after viewing key events"
                checked={settings.autoContinue}
                onChange={(checked) => updateSettings({ autoContinue: checked })}
              />

              <ToggleRow
                label="Confirm before Instant Result"
                sublabel="Prompt for confirmation before skipping to final whistle"
                checked={settings.confirmInstant}
                onChange={(checked) => updateSettings({ confirmInstant: checked })}
              />

              <ChoiceRow
                label="Club Navigation"
                sublabel="How you get to a room picked from the menu or a number key"
                value={settings.clubNavigation}
                options={[
                  ['walk', 'Walk between rooms'],
                  ['instant', 'Instant jump'],
                ]}
                onChange={(v) => updateSettings({ clubNavigation: v })}
              />

              <ToggleRow
                label="Auto-Skip Repeat Cutscenes"
                sublabel="Skip the matchday bus arrival once you have seen it"
                checked={settings.autoSkipCutscenes}
                onChange={(checked) => updateSettings({ autoSkipCutscenes: checked })}
              />

              <ChoiceRow
                label="Controls Hint Bar"
                sublabel="The keys along the bottom of the club (H shows or hides them)"
                value={settings.controlsHint}
                options={[
                  ['auto', 'Auto-hide'],
                  ['always', 'Always'],
                  ['minimal', 'Minimal'],
                ]}
                onChange={(v) => updateSettings({ controlsHint: v })}
              />

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '16px',
                }}
              >
                <div>
                  <div style={{ fontWeight: 500, fontSize: '14px' }}>Visual Guide</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                    {gameState
                      ? "Theo's eight tips, from the start"
                      : 'Start or load a career to replay the guide'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!gameState}
                  onClick={() => {
                    replayTutorial();
                    closeSettings();
                    showToast("Theo's guide is back, bottom-left.", 'success');
                  }}
                  style={choiceStyle(false, !gameState)}
                >
                  Replay Visual Guide
                </button>
              </div>

              {/* In-Match Knock Response (§12.19.1) */}
              <div>
                <label
                  style={{
                    display: 'block',
                    fontWeight: 600,
                    marginBottom: '8px',
                    fontSize: '14px',
                  }}
                >
                  In-Match Knock Response
                </label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {(
                    [
                      { id: 'ask', label: 'Ask every time' },
                      { id: 'always_off', label: 'Always take off' },
                      { id: 'play_on_if_late', label: 'Play on if late' },
                    ] as const
                  ).map((opt) => {
                    const active = (gameState?.knocksSetting ?? 'ask') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        onClick={() => setKnocksSetting(opt.id)}
                        style={{
                          padding: '8px 16px',
                          borderRadius: 'var(--radius-s)',
                          background: active ? 'var(--accent)' : 'var(--surface-3)',
                          color: active ? 'var(--accent-ink)' : 'var(--text)',
                          fontWeight: 600,
                          fontSize: '13px',
                          border: 'none',
                          cursor: 'pointer',
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'controls' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginBottom: '6px',
                    fontSize: '14px',
                  }}
                >
                  <span style={{ fontWeight: 500 }}>Mouse Look Sensitivity</span>
                  <span style={{ color: 'var(--text-dim)', fontVariantNumeric: 'tabular-nums' }}>
                    {settings.lookSensitivity.toFixed(1)}x
                  </span>
                </div>
                <input
                  type="range"
                  min="0.4"
                  max="2"
                  step="0.1"
                  value={settings.lookSensitivity}
                  aria-label="Mouse look sensitivity"
                  onChange={(e) => updateSettings({ lookSensitivity: parseFloat(e.target.value) })}
                  style={{ width: '100%', accentColor: 'var(--accent)', cursor: 'pointer' }}
                />
              </div>

              <ToggleRow
                label="Invert Camera Y"
                sublabel="Moving the mouse up looks down"
                checked={settings.invertY}
                onChange={(checked) => updateSettings({ invertY: checked })}
              />

              <ChoiceRow
                label="Look Mode"
                sublabel="Right-Drag Only keeps the cursor free while you look around"
                value={settings.lookMode}
                options={[
                  ['lockAndDrag', 'Click Lock + Right-Drag'],
                  ['dragOnly', 'Right-Drag Only'],
                ]}
                onChange={(v) => updateSettings({ lookMode: v })}
              />

              <ChoiceRow
                label="Follow Camera Distance"
                sublabel="How far behind you the camera sits (the wheel still zooms)"
                value={settings.followDistance}
                options={[
                  ['close', 'Close'],
                  ['default', 'Default'],
                  ['wide', 'Wide'],
                ]}
                onChange={(v) => updateSettings({ followDistance: v })}
              />

              <div
                style={{
                  background: '#0d1118',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-s)',
                  padding: '14px 16px',
                }}
              >
                <ControlsReference dragOnly={settings.lookMode === 'dragOnly'} />
              </div>
            </div>
          )}

          {activeTab === 'graphics' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div>
                <label
                  style={{
                    display: 'block',
                    fontWeight: 600,
                    marginBottom: '8px',
                    fontSize: '14px',
                  }}
                >
                  Visual Quality Preset
                </label>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {(['Auto', 'Low', 'Medium', 'High'] as const).map((q) => (
                    <button
                      key={q}
                      onClick={() => updateSettings({ quality: q })}
                      style={{
                        padding: '8px 16px',
                        borderRadius: 'var(--radius-s)',
                        background: settings.quality === q ? 'var(--accent)' : 'var(--surface-3)',
                        color: settings.quality === q ? 'var(--accent-ink)' : 'var(--text)',
                        fontWeight: 600,
                        fontSize: '13px',
                      }}
                    >
                      {q === 'Auto' ? formatAutoQualityLabel() : q}
                    </button>
                  ))}
                </div>
                <p
                  style={{
                    marginTop: '8px',
                    fontSize: '12px',
                    color: 'var(--text-dim)',
                    lineHeight: 1.4,
                  }}
                >
                  Auto picks Low on integrated or mobile GPUs and Medium on dedicated GPUs. Quality
                  changes apply next time the scene loads.
                </p>
              </div>

              <ChoiceRow
                label="Shadows"
                sublabel="High is sharper and costs more; Low quality always turns them off"
                value={settings.shadows}
                options={[
                  ['off', 'Off'],
                  ['standard', 'Standard'],
                  ['high', 'High'],
                ]}
                onChange={(v) => updateSettings({ shadows: v })}
              />

              <ToggleRow
                label="Show FPS Counter"
                sublabel="Frame rate in the corner, in the club and in 3D matches"
                checked={settings.fps}
                onChange={(checked) => updateSettings({ fps: checked })}
              />
            </div>
          )}

          {activeTab === 'accessibility' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <ToggleRow
                label="Reduce Motion"
                sublabel="Disable camera sweeps, pulses and slide transitions (room walks: Gameplay)"
                checked={settings.reduceMotion}
                onChange={(checked) => updateSettings({ reduceMotion: checked })}
              />

              <ToggleRow
                label="Larger UI Text (+12.5%)"
                sublabel="Increases base typography size across all management screens"
                checked={settings.largerText}
                onChange={(checked) => updateSettings({ largerText: checked })}
              />

              <ToggleRow
                label="Colour-blind Friendly Palette"
                sublabel="Use blue/orange high-contrast attribute and match rating scales"
                checked={settings.colorblind}
                onChange={(checked) => updateSettings({ colorblind: checked })}
              />

              <ChoiceRow
                label="Dialogue Captions"
                sublabel="Size of the spoken lines and stewards' announcements in the club"
                value={settings.captionSize}
                options={[
                  ['standard', 'Standard'],
                  ['large', 'Large'],
                ]}
                onChange={(v) => updateSettings({ captionSize: v })}
              />
            </div>
          )}

          {activeTab === 'data' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div
                style={{
                  background: 'var(--surface-2)',
                  padding: '16px',
                  borderRadius: 'var(--radius-m)',
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ fontWeight: 600, marginBottom: '4px' }}>Export Save File</div>
                <div style={{ fontSize: '13px', color: 'var(--text-dim)', marginBottom: '12px' }}>
                  Download your active season progress as a local JSON file.
                </div>
                <Button variant="secondary" size="s" onClick={handleExportSave}>
                  Export Active Save
                </Button>
              </div>

              <div
                style={{
                  background: 'var(--surface-2)',
                  padding: '16px',
                  borderRadius: 'var(--radius-m)',
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ fontWeight: 600, marginBottom: '4px' }}>Import Save File</div>
                <div style={{ fontSize: '13px', color: 'var(--text-dim)', marginBottom: '12px' }}>
                  Upload a previously exported touchline save file to resume playing.
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json"
                  onChange={handleImportSave}
                  style={{ fontSize: '13px', color: 'var(--text-dim)' }}
                />
              </div>

              <div
                style={{
                  background: 'var(--surface-2)',
                  padding: '16px',
                  borderRadius: 'var(--radius-m)',
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ fontWeight: 600, color: 'var(--danger)', marginBottom: '4px' }}>
                  Clear Save Data
                </div>
                <div style={{ fontSize: '13px', color: 'var(--text-dim)', marginBottom: '12px' }}>
                  Permanently remove all local saves from this browser profile.
                </div>
                <Button variant="danger" size="s" onClick={handleDeleteSaves}>
                  Delete All Saves
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {pendingConfirm?.kind === 'deleteAll' && (
        <ConfirmPanel
          open
          tone="danger"
          title="Delete all local saves?"
          confirmLabel="Delete all saves"
          cancelLabel="Keep it"
          requireText="DELETE"
          body={
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div>This permanently wipes every saved career stored in this browser.</div>
              {pendingConfirm.filledSlots.length > 0 ? (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                    maxHeight: '180px',
                    overflowY: 'auto',
                  }}
                >
                  {pendingConfirm.filledSlots.map((item) => (
                    <div
                      key={item.slot}
                      style={{
                        padding: '8px 10px',
                        borderRadius: '6px',
                        backgroundColor: 'rgba(229, 62, 62, 0.08)',
                        border: '1px solid rgba(229, 62, 62, 0.3)',
                      }}
                    >
                      <div style={{ color: '#F3F6FB', fontWeight: 600, fontSize: '13px' }}>
                        {item.label}: {item.meta.clubName} · MD {item.meta.matchday}
                      </div>
                      <div style={{ color: '#8E9AA8', fontSize: '12px' }}>
                        Manager {item.meta.managerName} · {formatSaveDate(item.meta.savedAt)}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: '6px',
                    backgroundColor: '#0B111F',
                    border: '1px solid #1E293B',
                    fontSize: '13px',
                    color: '#8E9AA8',
                  }}
                >
                  No local save slots are currently filled.
                </div>
              )}
              {gameState && (
                <div style={{ fontSize: '13px', color: '#D6E0EC' }}>
                  Your current career stays open until you quit; it will autosave again as you play.
                </div>
              )}
            </div>
          }
          onCancel={() => setPendingConfirm(null)}
          onConfirm={async () => {
            cancelPendingAutosave();
            const slotsToDelete = new Set<string>([
              ...SLOT_ORDER,
              ...pendingConfirm.filledSlots.map((s) => s.slot),
            ]);
            for (const slot of slotsToDelete) {
              await deleteSaveSlot(slot);
            }
            cancelPendingAutosave();
            await checkAutosave();
            showToast('All local saves deleted.', 'info');
            setPendingConfirm(null);
          }}
        />
      )}

      {pendingConfirm?.kind === 'import' && (
        <ConfirmPanel
          open
          tone="danger"
          title={`Load ${pendingConfirm.incoming.clubName}, MD ${pendingConfirm.incoming.matchday}?`}
          confirmLabel="Import & load"
          cancelLabel="Keep it"
          body={
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div>
                Importing writes to Autosave and replaces your open career. Anything since your last
                manual save is lost.
              </div>
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: '6px',
                  backgroundColor: '#0B111F',
                  border: '1px solid #1E293B',
                }}
              >
                <div
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    color: '#8E9AA8',
                    marginBottom: '3px',
                  }}
                >
                  Incoming save
                </div>
                <div style={{ color: '#F3F6FB', fontWeight: 600, fontSize: '13px' }}>
                  {pendingConfirm.incoming.clubName} · MD {pendingConfirm.incoming.matchday}
                </div>
                <div style={{ color: '#8E9AA8', fontSize: '12px' }}>
                  Manager {pendingConfirm.incoming.managerName} ·{' '}
                  {formatSaveDate(pendingConfirm.incoming.savedAt)}
                </div>
              </div>
              {gameState && (
                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: '6px',
                    backgroundColor: 'rgba(229, 62, 62, 0.08)',
                    border: '1px solid rgba(229, 62, 62, 0.3)',
                  }}
                >
                  <div
                    style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      color: '#FEB2B2',
                      marginBottom: '3px',
                    }}
                  >
                    Replacing open career
                  </div>
                  {(() => {
                    const currentMeta = buildSaveMeta(gameState);
                    return (
                      <>
                        <div style={{ color: '#F3F6FB', fontWeight: 600, fontSize: '13px' }}>
                          {currentMeta.clubName} · MD {currentMeta.matchday}
                        </div>
                        <div style={{ color: '#8E9AA8', fontSize: '12px' }}>
                          Manager {currentMeta.managerName}
                        </div>
                      </>
                    );
                  })()}
                </div>
              )}
            </div>
          }
          onCancel={() => setPendingConfirm(null)}
          onConfirm={async () => {
            await executeImport(pendingConfirm.file);
          }}
        />
      )}
    </Modal>
  );
};

const SliderRow: React.FC<{ label: string; value: number; onChange: (v: number) => void }> = ({
  label,
  value,
  onChange,
}) => (
  <div>
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        marginBottom: '6px',
        fontSize: '14px',
      }}
    >
      <span style={{ fontWeight: 500 }}>{label}</span>
      <span style={{ color: 'var(--text-dim)', fontVariantNumeric: 'tabular-nums' }}>{value}%</span>
    </div>
    <input
      type="range"
      min="0"
      max="100"
      value={value}
      onChange={(e) => onChange(parseInt(e.target.value, 10))}
      style={{
        width: '100%',
        accentColor: 'var(--accent)',
        cursor: 'pointer',
      }}
    />
  </div>
);

const ToggleRow: React.FC<{
  label: string;
  sublabel?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ label, sublabel, checked, onChange }) => (
  <div
    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}
  >
    <div>
      <div style={{ fontWeight: 500, fontSize: '14px' }}>{label}</div>
      {sublabel && <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>{sublabel}</div>}
    </div>
    <button
      onClick={() => onChange(!checked)}
      role="switch"
      aria-checked={checked}
      style={{
        width: '44px',
        height: '24px',
        borderRadius: '12px',
        background: checked ? 'var(--accent)' : 'var(--surface-3)',
        border: '1px solid var(--border)',
        position: 'relative',
        transition: 'background var(--dur-fast) var(--ease)',
        flexShrink: 0,
      }}
    >
      <div
        style={{
          width: '18px',
          height: '18px',
          borderRadius: '50%',
          background: checked ? 'var(--accent-ink)' : 'var(--text-dim)',
          position: 'absolute',
          top: '2px',
          left: checked ? '22px' : '3px',
          transition: 'left var(--dur-fast) var(--ease)',
        }}
      />
    </button>
  </div>
);

const choiceStyle = (active: boolean, disabled = false): React.CSSProperties => ({
  padding: '8px 14px',
  borderRadius: 'var(--radius-s)',
  background: active ? 'var(--accent)' : 'var(--surface-3)',
  color: active ? 'var(--accent-ink)' : 'var(--text)',
  fontWeight: 600,
  fontSize: '13px',
  border: 'none',
  cursor: disabled ? 'not-allowed' : 'pointer',
  opacity: disabled ? 0.5 : 1,
  whiteSpace: 'nowrap',
});

function ChoiceRow<T extends string>({
  label,
  sublabel,
  value,
  options,
  onChange,
}: {
  label: string;
  sublabel?: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div>
      <div style={{ fontWeight: 600, fontSize: '14px' }}>{label}</div>
      {sublabel && (
        <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginBottom: '8px' }}>
          {sublabel}
        </div>
      )}
      <div
        role="radiogroup"
        aria-label={label}
        style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}
      >
        {options.map(([id, text]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={value === id}
            onClick={() => onChange(id)}
            style={choiceStyle(value === id)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
