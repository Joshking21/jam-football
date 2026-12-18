// The monthly award presentation (core/game/monthlyAwards.ts): on the week summary after a block he or one of his
// players won. A plaque on its walnut board rises into the light, the brass plate is engraved with the winner, and the
// block's numbers sit beneath, the way a club photographs a trophy for its programme. Click or Enter to carry on.
import React, { useEffect, useState } from 'react';
import type { GameState } from '../../core/types';
import { Crest } from './Crest';
import { AwardFigure } from './AwardFigure';

const MONTH = ['', 'First', 'Second', 'Third', 'Fourth'];

const Plaque: React.FC<{
  kicker: string;
  name: string;
  club: string;
  shown: boolean;
  delay: number;
}> = ({ kicker, name, club, shown, delay }) => (
  <div
    style={{
      width: '220px',
      padding: '18px 16px 20px',
      borderRadius: '6px',
      background: 'linear-gradient(160deg, #6B4226 0%, #4A2C17 55%, #3A2211 100%)',
      boxShadow:
        'inset 0 0 0 2px rgba(255,255,255,0.06), inset 0 -10px 18px rgba(0,0,0,0.35), 0 18px 40px rgba(0,0,0,0.55)',
      textAlign: 'center',
      opacity: shown ? 1 : 0,
      transform: shown ? 'translateY(0) rotateX(0deg)' : 'translateY(26px) rotateX(18deg)',
      transition: `opacity 700ms ease ${delay}ms, transform 900ms cubic-bezier(.16,.8,.24,1) ${delay}ms`,
    }}
  >
    <div
      style={{
        margin: '0 auto 12px',
        width: '74px',
        height: '74px',
        borderRadius: '50%',
        background: 'radial-gradient(circle at 34% 30%, #F7E2A0, #C99A3A 55%, #8C6420 100%)',
        boxShadow: '0 3px 8px rgba(0,0,0,0.45), inset 0 0 0 3px rgba(255,255,255,0.18)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: "'Barlow Condensed', sans-serif",
        fontWeight: 800,
        fontSize: '13px',
        letterSpacing: '0.1em',
        color: '#5A3E12',
      }}
    >
      LEAGUE
    </div>
    <div
      style={{
        background: 'linear-gradient(180deg, #E9D08A, #C8A04A)',
        borderRadius: '2px',
        padding: '8px 10px',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.5), 0 1px 2px rgba(0,0,0,0.4)',
        color: '#3B2A0C',
      }}
    >
      <div
        style={{
          fontFamily: "'Barlow Condensed', sans-serif",
          fontWeight: 700,
          fontSize: '11px',
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
        }}
      >
        {kicker}
      </div>
      <div
        style={{
          fontFamily: "'Source Serif 4', serif",
          fontWeight: 700,
          fontSize: '17px',
          lineHeight: 1.2,
          margin: '3px 0 1px',
        }}
      >
        {name}
      </div>
      <div style={{ fontSize: '11px', letterSpacing: '0.04em' }}>{club}</div>
    </div>
  </div>
);

export const AwardCeremony: React.FC<{ gameState: GameState; onDone: () => void }> = ({
  gameState,
  onDone,
}) => {
  const cer = gameState.awardCeremony!;
  const club = gameState.clubs[gameState.userClubId]!;
  const player = cer.player ? gameState.players[cer.player.id] : undefined;
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setShown(true), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onDone();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [onDone]);

  const stat = (v: string | number, label: string) => (
    <div style={{ textAlign: 'center', minWidth: '58px' }}>
      <div
        style={{
          fontFamily: "'Barlow Condensed', sans-serif",
          fontWeight: 700,
          fontSize: '26px',
          color: '#F3F6FB',
          lineHeight: 1,
        }}
      >
        {v}
      </div>
      <div
        style={{
          fontSize: '10px',
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
          color: '#8C97A8',
          marginTop: '4px',
        }}
      >
        {label}
      </div>
    </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Monthly award"
      onClick={onDone}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1100,
        background:
          'radial-gradient(ellipse at 50% 38%, rgba(60,48,30,0.55) 0%, rgba(8,10,16,0.94) 62%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: "'Inter', sans-serif",
        color: '#F3F6FB',
        cursor: 'pointer',
        opacity: shown ? 1 : 0,
        transition: 'opacity 400ms ease',
        perspective: '900px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '22px' }}>
        <Crest
          clubId={club.id}
          code={club.code}
          primaryColor={club.colors.primary}
          secondaryColor={club.colors.secondary}
          size={40}
        />
        <div>
          <div
            style={{
              fontSize: '11px',
              letterSpacing: '0.18em',
              textTransform: 'uppercase',
              color: '#C9A75A',
            }}
          >
            League awards · {MONTH[cer.month] ?? ''} block of the season
          </div>
          <div
            style={{
              fontFamily: "'Barlow Condensed', sans-serif",
              fontWeight: 700,
              fontSize: '30px',
              letterSpacing: '0.02em',
            }}
          >
            {cer.manager && cer.player
              ? 'A double for ' + club.name
              : cer.manager
                ? 'Manager of the Month'
                : 'Player of the Month'}
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: '28px', marginBottom: '26px' }}>
        {cer.manager && (
          <div
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: '6px' }}>
              <AwardFigure who={{ kind: 'manager' }} club={club} delay={0.5} />
              <Plaque
                kicker="Manager of the Month"
                name={gameState.managerName}
                club={club.name}
                shown={shown}
                delay={150}
              />
            </div>
            <div style={{ display: 'flex', gap: '6px' }}>
              {stat(`${cer.manager.w}-${cer.manager.d}-${cer.manager.l}`, 'W-D-L')}
              {stat(cer.manager.pts, 'Points')}
              {stat(`${cer.manager.gd >= 0 ? '+' : ''}${cer.manager.gd}`, 'Goal diff')}
            </div>
          </div>
        )}
        {cer.player && player && (
          <div
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: '6px' }}>
              <Plaque
                kicker="Player of the Month"
                name={`${player.firstName} ${player.lastName}`}
                club={club.name}
                shown={shown}
                delay={cer.manager ? 450 : 150}
              />
              <AwardFigure
                who={{ kind: 'player', player }}
                club={club}
                delay={cer.manager ? 1.4 : 0.5}
              />
            </div>
            <div style={{ display: 'flex', gap: '6px' }}>
              {stat(cer.player.avg.toFixed(2), 'Avg rating')}
              {cer.player.cleanSheets > 0 && player.positions[0]?.pos === 'GK'
                ? stat(cer.player.cleanSheets, 'Clean sheets')
                : stat(cer.player.goals, 'Goals')}
              {stat(cer.player.assists, 'Assists')}
            </div>
          </div>
        )}
      </div>
      <div style={{ fontSize: '13px', color: '#A9B3C2', marginBottom: '6px' }}>
        The plaque goes into the trophy cabinet in the corridor.
      </div>
      <div
        style={{
          fontSize: '11px',
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
          color: '#6F7A8B',
        }}
      >
        Click or Enter to continue
      </div>
    </div>
  );
};
