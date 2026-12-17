// A League / FA case (core/people/faCases.ts): the chairman's summons, laid out as the case file on the boardroom
// table: the charge, the player, the proposed ban, and the three ways to answer it.
import React from 'react';
import type { FACase, FACaseChoice, Player } from '../../core/types';
import { faCaseChoices } from '../../core/people/faCases';

interface Props {
  faCase: FACase;
  player: Player | undefined;
  onChoice: (choice: FACaseChoice) => void;
}

export const FACaseModal: React.FC<Props> = ({ faCase, player, onChoice }) => {
  const choices = faCaseChoices(faCase);
  const kicker = faCase.type === 'doping' ? 'League Anti-Doping Panel' : 'Football Association · Regulatory';
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="fa-case-title"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        backgroundColor: 'rgba(12, 14, 20, 0.78)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: "'Inter', sans-serif",
      }}
    >
      <div
        style={{
          position: 'relative',
          backgroundColor: '#F6F1E6',
          borderLeft: '10px solid #5A1F1F',
          borderRadius: '4px',
          padding: '30px 38px 28px',
          maxWidth: '600px',
          width: '92%',
          boxShadow: '0 30px 60px rgba(0,0,0,0.5)',
        }}
      >
        {/* The wax seal of the summons. */}
        <div
          aria-hidden
          style={{
            position: 'absolute',
            top: '22px',
            right: '26px',
            width: '46px',
            height: '46px',
            borderRadius: '50%',
            background: 'radial-gradient(circle at 35% 30%, #B6413B, #7A1E1A 70%)',
            boxShadow: 'inset 0 0 0 4px rgba(0,0,0,0.12), 0 2px 4px rgba(0,0,0,0.3)',
          }}
        />
        <div
          style={{
            fontFamily: "'Barlow Condensed', sans-serif",
            fontWeight: 800,
            fontSize: '12px',
            letterSpacing: '0.16em',
            color: '#7A1E1A',
            textTransform: 'uppercase',
            marginBottom: '6px',
          }}
        >
          {kicker} · The chairman wants you in the boardroom
        </div>
        <h2
          id="fa-case-title"
          style={{ fontFamily: "'Source Serif 4', serif", fontSize: '25px', fontWeight: 700, margin: '0 0 4px', color: '#1B1A17' }}
        >
          {faCase.title}
        </h2>
        {player && (
          <div style={{ fontSize: '13px', color: '#6B6258', marginBottom: '14px' }}>
            {player.firstName} {player.lastName} · age {player.age} · {player.positions[0]?.pos ?? ''}
            {player.contract?.role ? ` · ${player.contract.role}` : ''}
          </div>
        )}
        <p style={{ fontSize: '14.5px', lineHeight: 1.55, color: '#3E3831', margin: '0 0 18px' }}>{faCase.description}</p>
        <div style={{ display: 'grid', gap: '10px' }}>
          {choices.map((c, i) => (
            <button
              key={c.id}
              onClick={() => onChoice(c.id)}
              autoFocus={i === 0}
              style={{
                textAlign: 'left',
                background: '#FFFDF8',
                border: '1px solid #D8CFBF',
                borderRadius: '4px',
                padding: '12px 14px',
                cursor: 'pointer',
                fontFamily: 'inherit',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.borderColor = '#7A1E1A')}
              onMouseLeave={(e) => (e.currentTarget.style.borderColor = '#D8CFBF')}
            >
              <div style={{ fontWeight: 700, fontSize: '14.5px', color: '#1B1A17', marginBottom: '3px' }}>{c.label}</div>
              <div style={{ fontSize: '13px', color: '#5E564C', lineHeight: 1.45 }}>{c.detail}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
