// The last step of the Esc order in the club (UX brief §2B): nothing left to step back from, so Esc pauses.
// A quiet panel in the room's own voice: Resume, Settings, the controls card, saves, back to the title.
import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { ControlsReference } from './ControlsReference';

export const PauseMenu: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const openSettings = useStore((s) => s.openSettings);
  const openLoadGame = useStore((s) => s.openLoadGame);
  const saveAutosave = useStore((s) => s.saveAutosave);
  const setScreen = useStore((s) => s.setScreen);
  const lookMode = useStore((s) => s.settings.lookMode);
  const clubName = useStore((s) =>
    s.gameState ? s.gameState.clubs[s.gameState.userClubId]?.name : '',
  );
  const [showKeys, setShowKeys] = useState(false);
  const firstRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    firstRef.current?.focus();
    // While paused the club takes no keys (no walking behind the menu); Esc resumes.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
      if (e.key !== 'Tab' && e.key !== 'Enter' && e.key !== ' ') e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const item = (label: string, onClick: () => void, ref?: React.Ref<HTMLButtonElement>) => (
    <button type="button" ref={ref} className="pause-menu__item" onClick={onClick}>
      {label}
    </button>
  );

  return (
    <div
      className="pause-menu"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-label="Paused" className="pause-menu__panel">
        <div className="pause-menu__kicker">{clubName}</div>
        <div className="pause-menu__title">Paused</div>
        <div className="pause-menu__items">
          {item('Resume', onClose, firstRef)}
          {item('Settings', () => {
            onClose();
            openSettings();
          })}
          {item(showKeys ? 'Hide Controls' : 'Controls', () => setShowKeys((v) => !v))}
          {item('Save / Load', () => {
            onClose();
            openLoadGame();
          })}
          {item('Quit to Title', () => {
            onClose();
            void saveAutosave().finally(() => setScreen('title'));
          })}
        </div>
        {showKeys && (
          <div className="pause-menu__keys">
            <ControlsReference dragOnly={lookMode === 'dragOnly'} />
          </div>
        )}
        <div className="pause-menu__foot">
          <kbd className="world-key">Esc</kbd> Resume · your career saves itself as you play
        </div>
      </div>
    </div>
  );
};
