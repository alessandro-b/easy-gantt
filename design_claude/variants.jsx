const VariantA = ({ tweaks = {} }) => {
  const dayWidth = tweaks.dayWidth || 22;
  const showCritical = tweaks.showCritical !== false;
  const showDeps = tweaks.showDeps !== false;
  const totalDays = 45;
  const days = Array.from({ length: totalDays }, (_, i) => i);
  const today = 12;
  const tasks = DEMO_TASKS;
  const rowH = 32;
  const sidebarCols = [
    { key: 'wbs', label: 'WBS', w: 44 },
    { key: 'name', label: 'Nome task', w: 220 },
    { key: 'ppl', label: 'Chi', w: 70 },
    { key: 'dur', label: 'gg', w: 36 },
    { key: 'eff', label: 'Eff%', w: 44 },
  ];
  const sidebarW = sidebarCols.reduce((a, c) => a + c.w, 0);

  return (
    <div style={{ width: 1240, height: 820, background: 'var(--paper)', display: 'flex', flexDirection: 'column', fontFamily: 'Kalam, cursive' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 16px', borderBottom: '1.5px solid var(--ink)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="wf-title" style={{ fontSize: 24 }}>◆ Gantt</div>
          <div style={{ fontSize: 13, color: 'var(--ink-2)' }}>Cliente: <b>Acme Corp</b> ▾ / Progetto: <b><span className="wf-underline">Re-platform 2026</span></b> ▾</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input className="wf-input" placeholder="cerca..." style={{ width: 120 }} />
          <Btn>Filtri ▾</Btn>
          <Btn>Baseline</Btn>
          <Btn variant="accent">+ Task</Btn>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 16px', borderBottom: '1px solid var(--ink-3)', fontSize: 12, background: 'var(--paper-2)' }}>
        <div style={{ display: 'flex', border: '1.25px solid var(--ink)', borderRadius: 4, overflow: 'hidden' }}>
          <span style={{ padding: '2px 8px' }}>giorno</span>
          <span style={{ padding: '2px 8px', background: 'var(--ink)', color: 'var(--paper)' }}>settimana</span>
          <span style={{ padding: '2px 8px' }}>mese</span>
        </div>
        <span>Inizio: <b>3 Mar 2026</b></span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <Chip dot="var(--crit)">critical</Chip>
          <Chip dot="var(--ok)">on track</Chip>
          <Chip dot="var(--ink-3)">done</Chip>
        </span>
      </div>

      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        <div style={{ width: sidebarW, borderRight: '1.5px solid var(--ink)' }}>
          <div style={{ display: 'flex', borderBottom: '1.5px solid var(--ink)', background: 'var(--paper-2)', height: 48, alignItems: 'flex-end' }}>
            {sidebarCols.map(c => <div key={c.key} style={{ width: c.w, padding: '4px 6px', fontSize: 11, fontWeight: 700 }}>{c.label}</div>)}
          </div>
          {tasks.map(t => (
            <div key={t.wbs} style={{ display: 'flex', height: rowH, borderBottom: '1px dashed var(--ink-3)', background: t.parent ? 'var(--paper-2)' : 'transparent', alignItems: 'center' }}>
              <div style={{ width: sidebarCols[0].w, padding: '0 6px', fontSize: 11, color: 'var(--ink-2)' }}>{t.wbs}</div>
              <div style={{ width: sidebarCols[1].w, padding: '0 6px', fontSize: 13, fontWeight: t.parent ? 700 : 400, paddingLeft: 6 + t.level * 14, display: 'flex', alignItems: 'center', gap: 4, overflow: 'hidden' }}>
                {t.parent && <span style={{ fontSize: 10 }}>▾</span>}
                {t.milestone && <span style={{ display: 'inline-block', width: 8, height: 8, background: 'var(--ink)', transform: 'rotate(45deg)' }} />}
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name}</span>
              </div>
              <div style={{ width: sidebarCols[2].w, padding: '0 6px', display: 'flex' }}>
                {t.ppl.slice(0, 2).map((p, idx) => {
                  const person = DEMO_PEOPLE.find(x => x.id === p);
                  return <span key={p} style={{ marginLeft: idx === 0 ? 0 : -8 }}><Avatar initials={person.initials.slice(0, 2)} color={person.color} /></span>;
                })}
              </div>
              <div style={{ width: sidebarCols[3].w, padding: '0 6px', fontSize: 11 }}>{t.dur || '—'}</div>
              <div style={{ width: sidebarCols[4].w, padding: '0 6px', fontSize: 11 }}>{t.effort ? `${t.effort}%` : '—'}</div>
            </div>
          ))}
        </div>

        <div style={{ flex: 1, overflow: 'auto', position: 'relative' }}>
          <div style={{ position: 'sticky', top: 0, zIndex: 2, background: 'var(--paper-2)', borderBottom: '1.5px solid var(--ink)', height: 48 }}>
            <div style={{ display: 'flex', height: 24, borderBottom: '1px dashed var(--ink-3)' }}>
              {Array.from({ length: Math.ceil(totalDays / 7) }, (_, w) => (
                <div key={w} style={{ width: 7 * dayWidth, fontSize: 11, padding: '4px 6px', borderRight: '1px solid var(--ink-3)', fontWeight: 700 }}>W{10 + w}</div>
              ))}
            </div>
            <div style={{ display: 'flex', height: 24 }}>
              {days.map(d => {
                const dow = (d + 1) % 7;
                const isWe = dow === 5 || dow === 6;
                return <div key={d} style={{ width: dayWidth, fontSize: 9, textAlign: 'center', color: isWe ? 'var(--ink-3)' : 'var(--ink-2)', background: isWe ? 'var(--paper-3)' : 'transparent' }}>{['L','M','M','G','V','S','D'][dow]}</div>;
              })}
            </div>
          </div>

          <div style={{ position: 'relative', minWidth: totalDays * dayWidth }}>
            {days.map(d => {
              const dow = (d + 1) % 7;
              if (dow !== 5 && dow !== 6) return null;
              return <div key={d} style={{ position: 'absolute', left: d * dayWidth, top: 0, bottom: 0, width: dayWidth, background: 'rgba(0,0,0,0.04)' }} />;
            })}
            <div style={{ position: 'absolute', left: today * dayWidth, top: 0, bottom: 0, borderLeft: '2px dashed var(--crit)', zIndex: 3 }}>
              <div style={{ position: 'absolute', top: -2, left: -22, fontSize: 10, color: 'var(--crit)', fontWeight: 700, background: 'var(--paper)', padding: '0 4px' }}>OGGI</div>
            </div>

            {tasks.map((t, i) => {
              const left = t.start * dayWidth + 2;
              const width = Math.max(t.dur * dayWidth - 4, 14);
              const top = i * rowH + 5;
              if (t.milestone) {
                return (
                  <div key={t.wbs} style={{ position: 'absolute', left: t.start * dayWidth - 8, top: top + 1 }}>
                    <span className="wf-milestone" style={{ background: showCritical && t.crit ? 'var(--crit)' : 'var(--ink)' }} />
                    <span style={{ position: 'absolute', left: 22, top: 0, fontSize: 11, whiteSpace: 'nowrap', fontWeight: 600 }}>{t.name}</span>
                  </div>
                );
              }
              const isCrit = showCritical && t.crit;
              return (
                <div key={t.wbs} className={`wf-bar ${t.status === 'done' ? 'done' : ''} ${isCrit ? 'crit' : ''}`}
                  style={{ position: 'absolute', left, top, width, height: t.parent ? 14 : 22, background: t.parent ? 'var(--ink)' : (isCrit ? '#fce8e5' : 'var(--paper-2)'), color: t.parent ? 'var(--paper)' : 'var(--ink)', fontSize: t.parent ? 10 : 12 }}>
                  {!t.parent && t.pct > 0 && <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${t.pct}%`, background: isCrit ? 'rgba(196,69,58,0.2)' : 'rgba(0,0,0,0.08)', borderRight: '1px solid var(--ink)' }} />}
                  <span style={{ position: 'relative', zIndex: 1, fontSize: t.parent ? 10 : 11, overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.parent ? '' : `${t.wbs} ${t.name}`}</span>
                </div>
              );
            })}

            {showDeps && (
              <svg style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: tasks.length * rowH, pointerEvents: 'none' }}>
                <defs>
                  <marker id="ah-a" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                    <path d="M0 0 L 5 3 L 0 6 z" fill={showCritical ? 'var(--crit)' : 'var(--ink)'} />
                  </marker>
                </defs>
                {[[1,2],[2,3],[3,5],[5,6],[5,7],[7,9],[6,9],[9,11],[10,11],[11,12],[12,13]].map(([fi, ti], k) => {
                  const f = tasks[fi], t2 = tasks[ti];
                  const fx = (f.start + f.dur) * dayWidth - 2;
                  const fy = fi * rowH + 5 + (f.parent ? 7 : 11);
                  const tx = t2.start * dayWidth + 2;
                  const ty = ti * rowH + 5 + (t2.parent ? 7 : 11);
                  const isCritArrow = showCritical && f.crit && t2.crit;
                  return <path key={k} d={`M ${fx} ${fy} L ${fx+4} ${fy} L ${fx+4} ${ty} L ${tx-2} ${ty}`} stroke={isCritArrow ? 'var(--crit)' : 'var(--ink-3)'} strokeWidth={isCritArrow ? 1.5 : 1} fill="none" strokeDasharray={isCritArrow ? '0' : '3 2'} markerEnd="url(#ah-a)" />;
                })}
              </svg>
            )}
          </div>
        </div>
      </div>

      <div style={{ height: 150, borderTop: '2px solid var(--ink)', display: 'flex', background: 'var(--paper-2)' }}>
        <div style={{ width: sidebarW, padding: '8px 10px', borderRight: '1.5px solid var(--ink)' }}>
          <div className="wf-title" style={{ fontSize: 18 }}>Carico settimanale</div>
          <div style={{ fontSize: 11, color: 'var(--ink-2)' }}>soglia: 100% · per persona</div>
        </div>
        <div style={{ flex: 1, padding: 8 }}>
          {[{id:'abe',l:[40,60,30,20,30,40,30]},{id:'gpi',l:[80,100,115,110,95,80,60]},{id:'mlu',l:[30,60,95,105,100,85,70]},{id:'fro',l:[20,40,70,85,75,60,40]}].map(p => {
            const pers = DEMO_PEOPLE.find(x => x.id === p.id);
            return (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', height: 26 }}>
                <div style={{ width: 50, fontSize: 11, fontWeight: 700 }}>{pers.initials}</div>
                <div style={{ flex: 1, display: 'flex', height: 22, gap: 2 }}>
                  {p.l.map((v, w) => {
                    const c = v > 100 ? 'var(--crit)' : v > 80 ? 'var(--warn)' : 'var(--ok)';
                    return <div key={w} style={{ flex: 1, height: 22, background: 'var(--paper)', border: '1px solid var(--ink)', position: 'relative' }}><div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${Math.min(v,130)*0.7}%`, background: c }} /><span style={{ position: 'relative', fontSize: 9, paddingLeft: 3, lineHeight: '22px' }}>{v}%</span></div>;
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

const VariantPlaceholder = ({ name, lens }) => (
  <div style={{ width: 1240, height: 820, background: 'var(--paper)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 16, fontFamily: 'Kalam, cursive' }}>
    <div className="wf-title" style={{ fontSize: 32 }}>{name}</div>
    <div style={{ fontSize: 14, color: 'var(--ink-2)', maxWidth: 400, textAlign: 'center' }}>{lens}</div>
    <Sticky>Variante alternativa — torna alla A per la versione completa.</Sticky>
  </div>
);

const VariantB = () => <VariantPlaceholder name="B · Outline first" lens="La gerarchia WBS è la star, mini-gantt come supporto laterale." />;
const VariantC = () => <VariantPlaceholder name="C · Per settimane" lens="Kanban temporale: ogni settimana è una colonna con i task previsti." />;
const VariantD = () => <VariantPlaceholder name="D · Per risorse" lens="Persone come righe, heatmap del carico, task come bar sotto." />;

const TaskEditor = () => (
  <div style={{ width: 520, minHeight: 640, background: 'var(--paper)', border: '1.5px solid var(--ink)', borderRadius: '8px 7px 9px 6px', fontFamily: 'Kalam, cursive', padding: 18 }}>
    <div className="wf-title" style={{ fontSize: 22 }}>Task editor</div>
    <div style={{ fontSize: 12, color: 'var(--ink-2)', marginBottom: 12 }}>WBS 2.1 · Wireframes · critical</div>
    <Sticky>Slide-over con tutti i campi del task: date, durata, effort, persone, predecessori, tag, note. Vedi versione hi-fi per dettaglio.</Sticky>
  </div>
);
const NewProjectFlow = () => (
  <div style={{ width: 760, minHeight: 560, background: 'var(--paper)', border: '1.5px solid var(--ink)', borderRadius: '8px 7px 9px 6px', fontFamily: 'Kalam, cursive', padding: 24 }}>
    <div className="wf-title" style={{ fontSize: 28 }}>Nuovo progetto</div>
    <div style={{ fontSize: 12, color: 'var(--ink-2)', marginBottom: 12 }}>step 1 di 3 · informazioni base</div>
    <Sticky>Onboarding wizard 3 step: base, persone+calendario, primo task. Vedi hi-fi per dettaglio.</Sticky>
  </div>
);
const BaselineCompare = () => (
  <div style={{ width: 760, minHeight: 480, background: 'var(--paper)', border: '1.5px solid var(--ink)', borderRadius: '8px 7px 9px 6px', fontFamily: 'Kalam, cursive', padding: 18 }}>
    <div className="wf-title" style={{ fontSize: 22 }}>Baseline · piano vs realtà</div>
    <Sticky>Confronto baseline salvata vs piano corrente, con delta in giorni.</Sticky>
  </div>
);
const CriticalPathBadge = () => (
  <div style={{ width: 320, background: 'var(--paper)', border: '1.5px solid var(--ink)', borderRadius: 6, padding: 14, fontFamily: 'Kalam, cursive' }}>
    <div className="wf-title" style={{ fontSize: 18, color: 'var(--crit)' }}>⚡ Critical Path</div>
    <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>10 task con float = 0</div>
  </div>
);

Object.assign(window, { VariantA, VariantB, VariantC, VariantD, TaskEditor, NewProjectFlow, BaselineCompare, CriticalPathBadge });
