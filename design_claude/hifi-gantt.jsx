/* Hi-fi Variant A — main Gantt screen */

const HFGantt = ({ tweaks = {} }) => {
  const showCrit = tweaks.showCritical !== false;
  const density = tweaks.density || 'compact';
  const workloadPos = tweaks.workloadPos || 'footer';
  const personFilter = tweaks.personFilter || null;
  const dragState = tweaks.dragState || null; // null | 'move' | 'resize' | 'dep'

  const rowH = density === 'spacious' ? 48 : density === 'comfortable' ? 40 : 32;
  const dayWidth = 26;
  const totalDays = 45;
  const today = 12;
  const days = Array.from({ length: totalDays }, (_, i) => i);

  const tasks = HF_TASKS;
  const sidebarCols = [
    { key: 'wbs', label: 'WBS', w: 50 },
    { key: 'name', label: 'Task', w: 240 },
    { key: 'ppl', label: 'Owner', w: 70 },
    { key: 'dur', label: 'Days', w: 44 },
    { key: 'eff', label: 'Effort', w: 56 },
    { key: 'pct', label: 'Progress', w: 80 },
  ];
  const sidebarW = sidebarCols.reduce((a, c) => a + c.w, 0);

  return (
    <div className="hf" style={{ width: 1280, height: 820, display: 'flex', flexDirection: 'column', borderRadius: 8, overflow: 'hidden', border: '1px solid var(--hf-line)' }}>
      <HFTopBar />
      <HFToolbar showCrit={showCrit} personFilter={personFilter} />

      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>
        {/* Main gantt area */}
        <div style={{ flex: 1, display: 'flex', minWidth: 0 }}>
          <Sidebar cols={sidebarCols} tasks={tasks} rowH={rowH} sidebarW={sidebarW} personFilter={personFilter} />
          <Timeline tasks={tasks} dayWidth={dayWidth} totalDays={totalDays} today={today} days={days} rowH={rowH} showCrit={showCrit} personFilter={personFilter} dragState={dragState} />
        </div>

        {/* Right workload sidebar */}
        {workloadPos === 'right' && <WorkloadSidebar />}
      </div>

      {workloadPos === 'footer' && <WorkloadFooterHF dayWidth={dayWidth} totalDays={totalDays} sidebarW={sidebarW} />}
    </div>
  );
};

const HFTopBar = () => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 48, padding: '0 14px', borderBottom: '1px solid var(--hf-line)', background: 'var(--hf-bg)', flexShrink: 0 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--hf-text-2)' }}>
      <div style={{ width: 22, height: 22, borderRadius: 6, background: 'var(--hf-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 12, fontWeight: 700 }}>G</div>
      <span style={{ color: 'var(--hf-text-3)' }}>Acme Corp</span>
      <span style={{ color: 'var(--hf-text-4)' }}>/</span>
      <span style={{ fontWeight: 600, color: 'var(--hf-text)' }}>Re-platform 2026</span>
      <HFIcon name="chevronDown" size={12} color="var(--hf-text-3)" />
    </div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <div style={{ position: 'relative' }}>
        <span style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', color: 'var(--hf-text-3)', display: 'flex' }}><HFIcon name="search" size={13} /></span>
        <input className="hf-input" placeholder="Search tasks…" style={{ width: 180, paddingLeft: 26, fontSize: 12 }} />
        <span style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', fontSize: 10, color: 'var(--hf-text-3)', background: 'var(--hf-bg-3)', padding: '1px 4px', borderRadius: 3 }}>⌘K</span>
      </div>
      <HFBtn icon="share" variant="ghost">Share</HFBtn>
      <HFBtn icon="download" variant="ghost">Export</HFBtn>
      <span style={{ width: 1, height: 18, background: 'var(--hf-line)', margin: '0 4px' }} />
      <HFAvatarStack ids={['abe', 'gpi', 'mlu', 'fro', 'sze']} size={24} max={4} />
      <HFBtn variant="primary" icon="plus">New task</HFBtn>
    </div>
  </div>
);

const HFToolbar = ({ showCrit, personFilter }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 40, padding: '0 14px', borderBottom: '1px solid var(--hf-line)', background: 'var(--hf-bg-2)', fontSize: 12, flexShrink: 0 }}>
    <div style={{ display: 'flex', border: '1px solid var(--hf-line)', borderRadius: 4, height: 26, overflow: 'hidden', background: 'var(--hf-bg)' }}>
      {['Day', 'Week', 'Month', 'Quarter'].map((v, i) => (
        <button key={v} className="hf-btn sm ghost" style={{ borderRadius: 0, height: 24, fontSize: 11, background: i === 1 ? 'var(--hf-bg-3)' : 'transparent', fontWeight: i === 1 ? 600 : 400, color: i === 1 ? 'var(--hf-text)' : 'var(--hf-text-2)', border: 'none' }}>{v}</button>
      ))}
    </div>
    <span style={{ color: 'var(--hf-text-3)' }}>·</span>
    <HFBtn icon="calendar" variant="ghost" size="sm">Mar 3 – May 12, 2026</HFBtn>
    <HFBtn icon="today" variant="ghost" size="sm">Today</HFBtn>

    <span style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
      {personFilter && (
        <HFChip variant="accent" style={{ height: 24 }}>
          <HFAvatar id={personFilter} size={14} ring={false} />
          Filtered: {HF_PEOPLE.find(p => p.id === personFilter)?.name}
          <HFIcon name="close" size={10} />
        </HFChip>
      )}
      {showCrit && <HFChip variant="crit" dot="var(--hf-crit)">Critical path on</HFChip>}
      <HFBtn icon="filter" variant="ghost" size="sm">Filter</HFBtn>
      <HFBtn variant="ghost" size="sm">Group: WBS</HFBtn>
      <HFBtn variant="ghost" size="sm" icon="settings"></HFBtn>
    </span>
  </div>
);

const Sidebar = ({ cols, tasks, rowH, sidebarW, personFilter }) => (
  <div style={{ width: sidebarW, borderRight: '1px solid var(--hf-line)', display: 'flex', flexDirection: 'column', background: 'var(--hf-bg)', flexShrink: 0 }}>
    <div style={{ display: 'flex', height: 56, borderBottom: '1px solid var(--hf-line)', background: 'var(--hf-bg-2)', alignItems: 'flex-end' }}>
      {cols.map(c => (
        <div key={c.key} style={{ width: c.w, padding: '0 10px 8px', fontSize: 10, fontWeight: 600, color: 'var(--hf-text-3)', textTransform: 'uppercase', letterSpacing: 0.4 }}>{c.label}</div>
      ))}
    </div>
    <div style={{ flex: 1, overflow: 'auto' }}>
      {tasks.map((t, i) => {
        const dimmed = personFilter && !t.parent && !t.ppl.includes(personFilter);
        return (
          <div key={t.wbs} style={{
            display: 'flex',
            height: rowH,
            borderBottom: '1px solid var(--hf-line)',
            background: t.parent ? 'var(--hf-bg-2)' : 'var(--hf-bg)',
            alignItems: 'center',
            opacity: dimmed ? 0.35 : 1,
          }}>
            <div style={{ width: cols[0].w, padding: '0 10px', fontSize: 11, color: 'var(--hf-text-3)', fontFamily: 'JetBrains Mono, ui-monospace, monospace' }}>{t.wbs}</div>
            <div style={{ width: cols[1].w, padding: '0 10px', display: 'flex', alignItems: 'center', gap: 6, paddingLeft: 10 + t.level * 14 }}>
              {t.parent ? <HFIcon name="chevronDown" size={11} color="var(--hf-text-3)" /> : <span style={{ width: 11 }} />}
              {t.milestone && <span className="hf-milestone" style={{ width: 9, height: 9, background: t.crit ? 'var(--hf-crit)' : 'var(--hf-text)' }} />}
              {!t.milestone && !t.parent && <StatusDot status={t.status} />}
              <span style={{
                fontSize: 13,
                fontWeight: t.parent ? 600 : 400,
                color: t.status === 'done' ? 'var(--hf-text-3)' : 'var(--hf-text)',
                textDecoration: t.status === 'done' ? 'line-through' : 'none',
                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
              }}>{t.name}</span>
            </div>
            <div style={{ width: cols[2].w, padding: '0 10px' }}>
              <HFAvatarStack ids={t.ppl} size={20} max={2} />
            </div>
            <div style={{ width: cols[3].w, padding: '0 10px', fontSize: 12, color: 'var(--hf-text-2)', fontVariantNumeric: 'tabular-nums' }}>{t.dur || '—'}</div>
            <div style={{ width: cols[4].w, padding: '0 10px', fontSize: 12, color: 'var(--hf-text-2)', fontVariantNumeric: 'tabular-nums' }}>{t.effort ? `${t.effort}%` : '—'}</div>
            <div style={{ width: cols[5].w, padding: '0 10px', display: 'flex', alignItems: 'center', gap: 6 }}>
              <div style={{ flex: 1, height: 4, background: 'var(--hf-bg-4)', borderRadius: 2, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${t.pct}%`, background: t.crit ? 'var(--hf-crit)' : 'var(--hf-accent)' }} />
              </div>
              <span style={{ fontSize: 10, color: 'var(--hf-text-3)', fontVariantNumeric: 'tabular-nums', minWidth: 26, textAlign: 'right' }}>{t.pct}%</span>
            </div>
          </div>
        );
      })}
    </div>
  </div>
);

const Timeline = ({ tasks, dayWidth, totalDays, today, days, rowH, showCrit, personFilter, dragState }) => {
  const monthStarts = [{ d: 0, label: 'March 2026' }, { d: 28, label: 'April 2026' }];
  return (
    <div style={{ flex: 1, overflow: 'auto', position: 'relative', background: 'var(--hf-bg)' }}>
      {/* Header */}
      <div style={{ position: 'sticky', top: 0, zIndex: 4, background: 'var(--hf-bg-2)', borderBottom: '1px solid var(--hf-line)', height: 56 }}>
        <div style={{ display: 'flex', height: 22, borderBottom: '1px solid var(--hf-line)' }}>
          {monthStarts.map((m, i) => (
            <div key={i} style={{
              width: (i === monthStarts.length - 1 ? totalDays - m.d : monthStarts[i + 1].d - m.d) * dayWidth,
              fontSize: 11, fontWeight: 600, color: 'var(--hf-text-2)',
              padding: '4px 10px', borderRight: '1px solid var(--hf-line)',
            }}>{m.label}</div>
          ))}
        </div>
        <div style={{ display: 'flex', height: 17 }}>
          {Array.from({ length: Math.ceil(totalDays / 7) }, (_, w) => (
            <div key={w} style={{ width: 7 * dayWidth, fontSize: 10, padding: '3px 8px', borderRight: '1px solid var(--hf-line)', color: 'var(--hf-text-3)', fontWeight: 500 }}>W{10 + w}</div>
          ))}
        </div>
        <div style={{ display: 'flex', height: 17 }}>
          {days.map(d => {
            const dow = (d + 1) % 7;
            const isWe = dow === 5 || dow === 6;
            const isToday = d === today;
            return (
              <div key={d} style={{
                width: dayWidth, fontSize: 9, textAlign: 'center', lineHeight: '17px',
                color: isToday ? 'var(--hf-accent)' : isWe ? 'var(--hf-text-4)' : 'var(--hf-text-3)',
                background: isWe ? 'var(--hf-bg-3)' : 'transparent',
                fontWeight: isToday ? 700 : 400,
                fontVariantNumeric: 'tabular-nums',
              }}>{d % 7 === 0 ? `${d + 3}` : d % 2 === 0 ? `${d + 3}` : ''}</div>
            );
          })}
        </div>
      </div>

      {/* Body */}
      <div style={{ position: 'relative', minWidth: totalDays * dayWidth, minHeight: tasks.length * rowH }}>
        {/* Weekend stripes */}
        {days.map(d => {
          const dow = (d + 1) % 7;
          if (dow !== 5 && dow !== 6) return null;
          return <div key={d} style={{ position: 'absolute', left: d * dayWidth, top: 0, bottom: 0, width: dayWidth, background: 'var(--hf-bg-2)', zIndex: 0 }} />;
        })}
        {/* Vertical day grid */}
        {Array.from({ length: Math.ceil(totalDays / 7) }, (_, w) => (
          <div key={w} style={{ position: 'absolute', left: w * 7 * dayWidth, top: 0, bottom: 0, borderLeft: '1px solid var(--hf-line)', zIndex: 0 }} />
        ))}
        {/* Row separators */}
        {tasks.map((t, i) => (
          <div key={t.wbs} style={{
            position: 'absolute', left: 0, right: 0,
            top: i * rowH, height: rowH,
            borderBottom: '1px solid var(--hf-line)',
            background: t.parent ? 'var(--hf-bg-2)' : 'transparent',
          }} />
        ))}
        {/* Today line */}
        <div style={{ position: 'absolute', left: today * dayWidth + dayWidth / 2, top: 0, bottom: 0, width: 0, borderLeft: '1.5px solid var(--hf-accent)', zIndex: 5 }}>
          <div style={{ position: 'absolute', top: -22, left: -22, fontSize: 9, color: 'var(--hf-accent)', fontWeight: 700, background: 'var(--hf-bg)', padding: '2px 5px', borderRadius: 3, border: '1px solid var(--hf-accent)', letterSpacing: 0.4 }}>TODAY</div>
        </div>

        {/* Bars */}
        {tasks.map((t, i) => {
          const dimmed = personFilter && !t.parent && !t.ppl.includes(personFilter);
          const isCrit = showCrit && t.crit;
          const top = i * rowH + (rowH - 22) / 2;

          if (t.milestone) {
            const ms = t.start * dayWidth + dayWidth / 2;
            return (
              <div key={t.wbs} style={{ position: 'absolute', left: ms - 7, top: i * rowH + (rowH - 14) / 2, zIndex: 2, opacity: dimmed ? 0.3 : 1 }}>
                <span className={`hf-milestone ${isCrit ? 'crit' : ''}`} />
                <span style={{ position: 'absolute', left: 22, top: -1, fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap', color: isCrit ? 'var(--hf-crit)' : 'var(--hf-text)' }}>{t.name}</span>
              </div>
            );
          }

          const left = t.start * dayWidth + 3;
          const width = Math.max(t.dur * dayWidth - 6, 16);

          if (t.parent) {
            return (
              <div key={t.wbs} style={{ position: 'absolute', left, top: i * rowH + (rowH - 8) / 2, width, opacity: dimmed ? 0.25 : 1 }}>
                <div className="hf-bar-parent" style={{ background: isCrit ? 'var(--hf-crit)' : 'var(--hf-text)' }} />
                <span style={{ position: 'absolute', left: 6, top: -16, fontSize: 10, color: 'var(--hf-text-3)', fontWeight: 600, letterSpacing: 0.2 }}>
                  {t.dur}d · {t.pct}%
                </span>
              </div>
            );
          }

          return (
            <div key={t.wbs} style={{ position: 'absolute', left, top, width, zIndex: 2, opacity: dimmed ? 0.3 : 1 }}>
              <div className={`hf-bar ${t.status === 'done' ? 'done' : ''} ${isCrit ? 'crit' : ''}`} style={{
                width: '100%',
                boxShadow: dragState && i === 5 ? 'var(--hf-shadow-lg)' : 'none',
                transform: dragState === 'move' && i === 5 ? 'translateX(34px)' : 'none',
              }}>
                <div className="hf-bar-fill" />
                <div className="hf-bar-progress" style={{ width: `${t.pct}%` }} />
                <span style={{ position: 'relative', zIndex: 1, padding: '0 8px', display: 'flex', alignItems: 'center', gap: 6, width: '100%', overflow: 'hidden' }}>
                  <span style={{ fontSize: 11, fontWeight: 600, color: t.pct > 50 && !isCrit ? '#fff' : 'var(--hf-text)', textShadow: t.pct > 50 && !isCrit ? '0 0 2px rgba(0,0,0,0.2)' : 'none', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.name}</span>
                  <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 4 }}>
                    {t.ppl[0] && <HFAvatar id={t.ppl[0]} size={16} ring={false} />}
                  </span>
                </span>
              </div>

              {/* Drag handles when dragging */}
              {dragState && i === 5 && (
                <>
                  <div style={{ position: 'absolute', left: -3, top: -3, right: -3, bottom: -3, border: '1.5px solid var(--hf-accent)', borderRadius: 6, pointerEvents: 'none' }} />
                  {dragState === 'resize' && (
                    <div style={{ position: 'absolute', right: -8, top: '50%', transform: 'translateY(-50%)', width: 14, height: 14, borderRadius: '50%', background: 'var(--hf-accent)', border: '2px solid #fff', boxShadow: 'var(--hf-shadow)' }} />
                  )}
                  <div style={{ position: 'absolute', top: -28, left: 0, fontSize: 10, fontWeight: 600, color: '#fff', background: 'var(--hf-text)', padding: '3px 7px', borderRadius: 4, whiteSpace: 'nowrap' }}>
                    {dragState === 'move' ? 'Mar 12 → Mar 18 · +1d shift' : 'Mar 10 → Mar 19 · 7d (was 6d)'}
                  </div>
                </>
              )}
            </div>
          );
        })}

        {/* Dependency arrows */}
        <DependencyArrows tasks={tasks} dayWidth={dayWidth} rowH={rowH} showCrit={showCrit} />
      </div>
    </div>
  );
};

const DependencyArrows = ({ tasks, dayWidth, rowH, showCrit }) => {
  const deps = [
    [1, 2], [2, 3], [3, 5], [5, 7], [6, 7], [7, 9], [7, 10], [9, 11], [10, 11], [11, 12], [12, 13]
  ];
  return (
    <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 1 }}>
      <defs>
        <marker id="hf-ah" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
          <path d="M0 0 L 5 3 L 0 6 z" fill="var(--hf-text-3)" />
        </marker>
        <marker id="hf-ah-c" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
          <path d="M0 0 L 5 3 L 0 6 z" fill="var(--hf-crit)" />
        </marker>
      </defs>
      {deps.map(([fi, ti], k) => {
        const f = tasks[fi], t = tasks[ti];
        const fx = (f.start + f.dur) * dayWidth - 3;
        const fy = fi * rowH + rowH / 2;
        const tx = t.start * dayWidth + 3;
        const ty = ti * rowH + rowH / 2;
        const isCritArrow = showCrit && f.crit && t.crit;
        const color = isCritArrow ? 'var(--hf-crit)' : 'var(--hf-text-4)';
        return (
          <path key={k}
            d={`M ${fx} ${fy} L ${fx + 6} ${fy} L ${fx + 6} ${ty} L ${tx - 4} ${ty}`}
            stroke={color} strokeWidth={isCritArrow ? 1.5 : 1} fill="none"
            markerEnd={`url(#${isCritArrow ? 'hf-ah-c' : 'hf-ah'})`} />
        );
      })}
    </svg>
  );
};

const WorkloadFooterHF = ({ dayWidth, totalDays, sidebarW }) => {
  const weeks = Math.ceil(totalDays / 7);
  const data = {
    abe: [40, 50, 30, 25, 20, 30, 40],
    gpi: [80, 100, 115, 110, 95, 80, 60],
    mlu: [30, 60, 95, 105, 100, 85, 70],
    fro: [20, 40, 70, 85, 75, 80, 60],
    sze: [10, 20, 35, 45, 30, 60, 50],
  };

  return (
    <div style={{ height: 168, borderTop: '1px solid var(--hf-line)', display: 'flex', background: 'var(--hf-bg)', flexShrink: 0 }}>
      <div style={{ width: sidebarW, padding: '12px 14px', borderRight: '1px solid var(--hf-line)', background: 'var(--hf-bg-2)' }}>
        <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Weekly workload</div>
        <div style={{ fontSize: 11, color: 'var(--hf-text-3)', marginBottom: 10 }}>Threshold 100% · per person</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 10, color: 'var(--hf-text-2)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, background: 'var(--hf-ok)', borderRadius: 2 }} /> ≤ 80%</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, background: 'var(--hf-warn)', borderRadius: 2 }} /> 80–100%</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, background: 'var(--hf-crit)', borderRadius: 2 }} /> &gt; 100%</div>
        </div>
      </div>
      <div style={{ flex: 1, overflow: 'auto', position: 'relative' }}>
        <div style={{ display: 'flex', height: 22, borderBottom: '1px solid var(--hf-line)', background: 'var(--hf-bg-2)', position: 'sticky', top: 0, zIndex: 1 }}>
          {Array.from({ length: weeks }, (_, w) => (
            <div key={w} style={{ width: 7 * dayWidth, padding: '4px 8px', fontSize: 10, fontWeight: 500, color: 'var(--hf-text-3)', borderRight: '1px solid var(--hf-line)' }}>W{10 + w}</div>
          ))}
        </div>
        <div>
          {HF_PEOPLE.map(p => (
            <div key={p.id} style={{ display: 'flex', height: 28, borderBottom: '1px solid var(--hf-line)', alignItems: 'center' }}>
              <div style={{ position: 'sticky', left: 0, width: 0, zIndex: 1 }}>
                <div style={{ position: 'absolute', left: 8, top: -10, display: 'flex', alignItems: 'center', gap: 6, background: 'var(--hf-bg)', padding: '4px 6px', borderRadius: 4 }}>
                  <HFAvatar id={p.id} size={16} ring={false} />
                  <span style={{ fontSize: 11, fontWeight: 500 }}>{p.initials}</span>
                </div>
              </div>
              <div style={{ display: 'flex', height: 22, marginLeft: 70 }}>
                {data[p.id].map((v, w) => {
                  const c = v > 100 ? 'var(--hf-crit)' : v > 80 ? 'var(--hf-warn)' : 'var(--hf-ok)';
                  const cs = v > 100 ? 'var(--hf-crit-soft)' : v > 80 ? 'var(--hf-warn-soft)' : 'var(--hf-ok-soft)';
                  return (
                    <div key={w} style={{ width: 7 * dayWidth, padding: '0 8px', display: 'flex', alignItems: 'center', borderRight: '1px solid var(--hf-line)' }}>
                      <div style={{ flex: 1, height: 12, background: cs, borderRadius: 2, position: 'relative', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${Math.min(v, 100)}%`, background: c }} />
                        {v > 100 && <div style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: `${Math.min((v - 100), 30)}%`, background: c, borderLeft: '1px dashed #fff' }} />}
                      </div>
                      <span style={{ fontSize: 10, fontWeight: 600, marginLeft: 6, color: v > 100 ? 'var(--hf-crit)' : 'var(--hf-text-2)', fontVariantNumeric: 'tabular-nums', minWidth: 28 }}>{v}%</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

const WorkloadSidebar = () => (
  <div style={{ width: 280, borderLeft: '1px solid var(--hf-line)', padding: 16, background: 'var(--hf-bg-2)', overflow: 'auto', flexShrink: 0 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
      <span style={{ fontSize: 13, fontWeight: 600 }}>Workload</span>
      <span style={{ fontSize: 11, color: 'var(--hf-text-3)' }}>this week</span>
    </div>
    {HF_PEOPLE.map(p => {
      const v = { abe: 30, gpi: 115, mlu: 105, fro: 75, sze: 35 }[p.id];
      const c = v > 100 ? 'var(--hf-crit)' : v > 80 ? 'var(--hf-warn)' : 'var(--hf-ok)';
      const cs = v > 100 ? 'var(--hf-crit-soft)' : v > 80 ? 'var(--hf-warn-soft)' : 'var(--hf-ok-soft)';
      return (
        <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', borderBottom: '1px solid var(--hf-line)' }}>
          <HFAvatar id={p.id} size={26} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 12, fontWeight: 500 }}>{p.name.split(' ')[0]}</div>
            <div style={{ fontSize: 10, color: 'var(--hf-text-3)' }}>{p.name.split(' ')[1]}</div>
          </div>
          <div style={{ width: 70 }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: c, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{v}%</div>
            <div style={{ height: 4, background: cs, borderRadius: 2, marginTop: 3, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${Math.min(v, 100)}%`, background: c }} />
            </div>
          </div>
        </div>
      );
    })}
    <div style={{ marginTop: 14, padding: 10, background: 'var(--hf-crit-soft)', border: '1px solid var(--hf-crit-border)', borderRadius: 6, fontSize: 11, color: 'var(--hf-crit)', display: 'flex', gap: 8, alignItems: 'flex-start' }}>
      <HFIcon name="bolt" size={13} />
      <div style={{ flex: 1, lineHeight: 1.4 }}>
        <b>2 overloads</b> this week — Giovanni at 115%, Marco at 105%. Suggested rebalancing available.
      </div>
    </div>
  </div>
);

Object.assign(window, { HFGantt });
