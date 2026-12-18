// Implements SPEC §11.19 Week Summary screen (on-air broadcast world)
// Round match results, updated table excerpt, medical updates, training growth, finance line, Continue.
import { AwardFigure } from '../components/AwardFigure';
import React from 'react';
import { useStore } from '../../state/store';
import { Panel } from '../components/Panel';
import { Button } from '../components/Button';
import { Crest } from '../components/Crest';
import { Ticker } from '../components/Ticker';
import { formatMoney } from '../../core/math';
import { Player } from '../../core/types';
import { DisciplineIncidentModal } from '../components/DisciplineIncidentModal';
import { FACaseModal } from '../components/FACaseModal';
import { AwardCeremony } from '../components/AwardCeremony';
import { RushBackModal } from '../components/RushBackModal';
import {
  Calendar,
  DollarSign,
  TrendingUp,
  Activity,
  ArrowRight,
  CheckCircle2,
  MessageSquare,
  ChevronRight,
} from 'lucide-react';

export const WeekSummaryScreen: React.FC = () => {
  const gameState = useStore((state) => state.gameState);
  const advanceGame = useStore((state) => state.advanceGame);
  const openConversationModal = useStore((state) => state.openConversationModal);
  const resolveDisciplineDecision = useStore((state) => state.resolveDisciplineDecision);
  const resolveFACaseDecision = useStore((state) => state.resolveFACaseDecision);
  const resolveRushBackOffer = useStore((state) => state.resolveRushBackOffer);
  const dismissAwardCeremony = useStore((state) => state.dismissAwardCeremony);

  if (!gameState) return null;

  const userClub = gameState.clubs[gameState.userClubId];
  if (!userClub) return null;

  // Round results
  const completedMatchday = Math.max(1, gameState.matchday);
  const roundFixtures = gameState.fixtures.filter(
    (f) => f.matchday === completedMatchday && f.result !== null,
  );

  // Stars of the round: each game's man of the match, best rating first (his last match rating).
  const stars = roundFixtures
    .map((f) => {
      const p = f.result ? gameState.players[f.result.motm] : undefined;
      if (!p || !f.result) return null;
      const home = p.clubId === f.homeId;
      const goals = f.result.scorers.filter((sc) => sc.playerId === p.id && !sc.ownGoal).length;
      return {
        p,
        club: p.clubId ? gameState.clubs[p.clubId] : undefined,
        rating: p.form[p.form.length - 1] ?? 0,
        goals,
        line: `${gameState.clubs[f.homeId]?.shortName ?? ''} ${f.result.homeGoals}-${f.result.awayGoals} ${gameState.clubs[f.awayId]?.shortName ?? ''}`,
        home,
      };
    })
    .filter((x): x is NonNullable<typeof x> => !!x && !!x.club)
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 3);

  // Table excerpt (top 3 + user)
  const top3 = gameState.table.slice(0, 3);
  const userRankIndex = gameState.table.findIndex((r) => r.clubId === userClub.id);
  const userRow = gameState.table[userRankIndex];
  const userPosition = userRankIndex >= 0 ? userRankIndex + 1 : 1;

  // Injured squad players
  const injuredPlayers = userClub.squad
    .map((id) => gameState.players[id])
    .filter((p): p is Player => p != null && p.injury !== null);

  const handleNextMatchday = async () => {
    await advanceGame();
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        position: 'relative',
      }}
    >
      <div className="app-content-area" style={{ flex: 1 }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '24px',
            maxWidth: '1100px',
            margin: '0 auto',
          }}
        >
          {/* Header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottom: '1px solid var(--border)',
              paddingBottom: '16px',
            }}
          >
            <div>
              <h1
                style={{
                  fontSize: '32px',
                  fontFamily: 'var(--font-head)',
                  margin: 0,
                }}
              >
                WEEK {completedMatchday} SUMMARY & DIGEST
              </h1>
              <div
                className="broadcast-label"
                style={{ color: 'var(--text-dim)', marginTop: '2px' }}
              >
                Matchday {completedMatchday} of 18 Complete · Weekly Review
              </div>
            </div>

            <Button
              variant="primary"
              size="l"
              onClick={handleNextMatchday}
              disabled={Boolean(
                (gameState.activeIncident && !gameState.activeIncident.resolved) ||
                  (gameState.activeFACase && !gameState.activeFACase.resolved),
              )}
              title={
                gameState.activeIncident && !gameState.activeIncident.resolved
                  ? 'Resolve pending disciplinary incident before continuing'
                  : gameState.activeFACase && !gameState.activeFACase.resolved
                    ? 'Decide the League / FA case before continuing'
                    : undefined
              }
              style={{ minWidth: '180px' }}
            >
              Advance Week <ArrowRight size={18} />
            </Button>
          </div>

          {/* Player at the Door Alert (§12.9, §14.11.3) */}
          {gameState.activeConversation && (
            <div
              style={{
                backgroundColor: 'var(--surface-elevated, #161b22)',
                border: '1px solid var(--border-subtle, #30363d)',
                borderLeft: '4px solid var(--accent, #3b82f6)',
                borderRadius: '4px',
                padding: '14px 20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '16px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <MessageSquare
                  size={22}
                  style={{ color: 'var(--accent, #3b82f6)', flexShrink: 0 }}
                />
                <div>
                  <div style={{ fontWeight: 700, fontSize: '15px', color: 'var(--text)' }}>
                    Player at Your Office Door:{' '}
                    {gameState.players[gameState.activeConversation.playerId]?.knownAs ??
                      gameState.players[gameState.activeConversation.playerId]?.lastName}
                  </div>
                  <div style={{ fontSize: '13px', color: 'var(--text-dim)', marginTop: '2px' }}>
                    "{gameState.activeConversation.opening.text}"
                  </div>
                </div>
              </div>
              <Button variant="primary" size="m" onClick={openConversationModal}>
                Speak with Player <ChevronRight size={16} />
              </Button>
            </div>
          )}

          {/* Stars of the round: the best man of the match walks up beside his numbers (like the monthly awards). */}
          {stars.length > 0 && !gameState.awardCeremony && (
            <Panel title={`STARS OF MATCHDAY ${completedMatchday}`}>
              <div style={{ display: 'flex', gap: '20px', alignItems: 'flex-end' }}>
                <AwardFigure who={{ kind: 'player', player: stars[0]!.p }} club={stars[0]!.club!} delay={0.4} />
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1, paddingBottom: '8px' }}>
                  {stars.map((st, i) => (
                    <div
                      key={st.p.id}
                      style={{
                        display: 'flex',
                        alignItems: 'baseline',
                        gap: '14px',
                        padding: i === 0 ? '10px 14px' : '6px 14px',
                        background: i === 0 ? 'var(--surface-2)' : 'transparent',
                        borderLeft: `3px solid ${i === 0 ? 'var(--accent)' : 'var(--border)'}`,
                      }}
                    >
                      <span style={{ fontFamily: 'var(--font-head)', fontSize: i === 0 ? '26px' : '18px', minWidth: '46px' }}>
                        {st.rating ? st.rating.toFixed(1) : '–'}
                      </span>
                      <span style={{ fontFamily: 'var(--font-head)', fontSize: i === 0 ? '20px' : '15px', flex: 1 }}>
                        {st.p.firstName} {st.p.lastName}
                        <span style={{ color: 'var(--text-dim)', fontSize: '13px', marginLeft: '10px', fontFamily: 'var(--font-body)' }}>
                          {st.club!.name}
                        </span>
                      </span>
                      <span style={{ color: 'var(--text-dim)', fontSize: '13px' }}>
                        {st.goals > 0 ? `${st.goals} goal${st.goals > 1 ? 's' : ''} · ` : ''}
                        {st.line}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </Panel>
          )}

          {/* Grid: Round Results + Table Excerpt */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1.2fr 1fr',
              gap: '24px',
            }}
          >
            {/* Round Fixtures Results */}
            <Panel title={`MATCHDAY ${completedMatchday} RESULTS`}>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                {roundFixtures.length === 0 ? (
                  <div
                    style={{
                      padding: '32px 16px',
                      textAlign: 'center',
                      color: 'var(--text-dim)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <Calendar size={28} style={{ opacity: 0.4 }} />
                    <div style={{ fontSize: '14px', fontWeight: 600 }}>No results recorded yet</div>
                    <div style={{ fontSize: '12px' }}>
                      Matchday {completedMatchday} fixtures have not kicked off.
                    </div>
                  </div>
                ) : (
                  roundFixtures.map((fix) => {
                    const home = gameState.clubs[fix.homeId];
                    const away = gameState.clubs[fix.awayId];
                    if (!home || !away) return null;
                    const isUser = home.id === userClub.id || away.id === userClub.id;

                    return (
                      <div
                        key={fix.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '8px 12px',
                          backgroundColor: isUser ? 'var(--surface-3)' : 'var(--surface-2)',
                          borderRadius: 'var(--radius-s)',
                          borderLeft: isUser ? '3px solid var(--accent)' : '3px solid transparent',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            flex: 1,
                            justifyContent: 'flex-end',
                          }}
                        >
                          <span style={{ fontWeight: 600, fontSize: '13px' }}>
                            {home.shortName}
                          </span>
                          <Crest
                            clubId={home.id}
                            code={home.code}
                            primaryColor={home.colors.primary}
                            secondaryColor={home.colors.secondary}
                            size={18}
                          />
                        </div>

                        <div
                          className="stat-number tabular-nums"
                          style={{
                            padding: '0 16px',
                            fontWeight: 700,
                            fontSize: '15px',
                          }}
                        >
                          {fix.result?.homeGoals} - {fix.result?.awayGoals}
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            flex: 1,
                            justifyContent: 'flex-start',
                          }}
                        >
                          <Crest
                            clubId={away.id}
                            code={away.code}
                            primaryColor={away.colors.primary}
                            secondaryColor={away.colors.secondary}
                            size={18}
                          />
                          <span style={{ fontWeight: 600, fontSize: '13px' }}>
                            {away.shortName}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </Panel>

            {/* Table Excerpt */}
            <Panel title="UPDATED TABLE STANDINGS">
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                {top3.map((row, index) => {
                  const club = gameState.clubs[row.clubId];
                  if (!club) return null;
                  const isUser = row.clubId === userClub.id;
                  const pos = index + 1;
                  return (
                    <div
                      key={row.clubId}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 10px',
                        backgroundColor: isUser ? 'var(--surface-3)' : 'transparent',
                        borderRadius: 'var(--radius-s)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                        }}
                      >
                        <span
                          className="tabular-nums"
                          style={{
                            fontWeight: 700,
                            color: pos === 1 ? 'var(--gold)' : 'var(--text-dim)',
                          }}
                        >
                          {pos}.
                        </span>
                        <Crest
                          clubId={club.id}
                          code={club.code}
                          primaryColor={club.colors.primary}
                          secondaryColor={club.colors.secondary}
                          size={18}
                        />
                        <span style={{ fontWeight: isUser ? 700 : 500 }}>{club.name}</span>
                      </div>
                      <span className="stat-number tabular-nums" style={{ fontWeight: 700 }}>
                        {row.pts} pts
                      </span>
                    </div>
                  );
                })}

                {userRow && userPosition > 3 && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      backgroundColor: 'var(--surface-3)',
                      borderRadius: 'var(--radius-s)',
                      borderTop: '1px dashed var(--border)',
                      marginTop: '4px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                      }}
                    >
                      <span
                        className="tabular-nums"
                        style={{
                          fontWeight: 700,
                          color: 'var(--accent-text)',
                        }}
                      >
                        {userPosition}.
                      </span>
                      <Crest
                        clubId={userClub.id}
                        code={userClub.code}
                        primaryColor={userClub.colors.primary}
                        secondaryColor={userClub.colors.secondary}
                        size={18}
                      />
                      <span style={{ fontWeight: 700 }}>{userClub.name}</span>
                    </div>
                    <span className="stat-number tabular-nums" style={{ fontWeight: 700 }}>
                      {userRow.pts} pts
                    </span>
                  </div>
                )}
              </div>
            </Panel>
          </div>

          {/* Medical & Finances Row */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '24px',
            }}
          >
            {/* Medical / Injuries */}
            <Panel title="PHYSIO & INJURY REPORT">
              <div style={{ fontSize: '14px' }}>
                {injuredPlayers.length === 0 ? (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      color: 'var(--win)',
                    }}
                  >
                    <CheckCircle2 size={16} />
                    <span>Full squad fit and available. No active injuries.</span>
                  </div>
                ) : (
                  injuredPlayers.map((p) => (
                    <div
                      key={p.id}
                      style={{
                        padding: '8px 0',
                        borderBottom: '1px solid var(--border)',
                      }}
                    >
                      <strong style={{ color: 'var(--loss)' }}>{p.knownAs ?? p.lastName}:</strong>{' '}
                      {p.injury?.kind} ({p.injury?.matchdaysOut}{' '}
                      {p.injury?.matchdaysOut === 1 ? 'matchday' : 'matchdays'} remaining)
                    </div>
                  ))
                )}
              </div>
            </Panel>

            {/* Financial Ledger Update */}
            <Panel title="FINANCE SUMMARY">
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  fontSize: '14px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                  }}
                >
                  <span style={{ color: 'var(--text-dim)' }}>TV / League Distribution:</span>
                  <strong className="tabular-nums" style={{ color: 'var(--win)' }}>
                    +€600,000
                  </strong>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                  }}
                >
                  <span style={{ color: 'var(--text-dim)' }}>Commercial / Gate Revenue:</span>
                  <strong className="tabular-nums" style={{ color: 'var(--win)' }}>
                    +{formatMoney(userClub.reputation * 150000)}
                  </strong>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    borderTop: '1px solid var(--border)',
                    paddingTop: '6px',
                  }}
                >
                  <span style={{ color: 'var(--text-dim)' }}>Closing Bank Balance:</span>
                  <strong
                    className="stat-number tabular-nums"
                    style={{
                      color: userClub.balance >= 0 ? 'var(--text)' : 'var(--loss)',
                    }}
                  >
                    {formatMoney(userClub.balance)}
                  </strong>
                </div>
              </div>
            </Panel>
          </div>
        </div>
      </div>

      {/* Disciplinary Incident Modal (§12.20) */}
      {gameState.activeIncident && !gameState.activeIncident.resolved && (
        <DisciplineIncidentModal
          incident={gameState.activeIncident}
          players={gameState.players}
          onChoice={resolveDisciplineDecision}
        />
      )}

      {/* League / FA case: the chairman's summons (core/people/faCases.ts) */}
      {gameState.activeFACase &&
        !gameState.activeFACase.resolved &&
        !(gameState.activeIncident && !gameState.activeIncident.resolved) && (
          <FACaseModal
            faCase={gameState.activeFACase}
            player={gameState.players[gameState.activeFACase.playerId]}
            onChoice={resolveFACaseDecision}
          />
        )}

      {/* The monthly award presentation, before anything else this week */}
      {gameState.awardCeremony && (
        <AwardCeremony gameState={gameState} onDone={dismissAwardCeremony} />
      )}

      {/* Rushing Player Back Modal (§12.19.2) */}
      {gameState.pendingRushBack &&
        !gameState.pendingRushBack.resolved &&
        gameState.players[gameState.pendingRushBack.playerId] && (
          <RushBackModal
            player={gameState.players[gameState.pendingRushBack.playerId]!}
            onChoice={resolveRushBackOffer}
          />
        )}

      <Ticker
        items={[
          `Matchday ${completedMatchday} results are in`,
          'Recovery sessions completed on training pitches',
          'Focus shifts toward next competitive matchday',
        ]}
      />
    </div>
  );
};
