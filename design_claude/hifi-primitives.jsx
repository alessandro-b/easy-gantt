/* Hi-fi primitives — shared components */

const HF_PEOPLE = [
  { id: 'abe', initials: 'AB', name: 'Alessandra Belli',  bg: '#5b6cff' },
  { id: 'gpi', initials: 'GP', name: 'Giovanni Pini',     bg: '#0a8a5a' },
  { id: 'mlu', initials: 'ML', name: 'Marco Luzi',        bg: '#d97757' },
  { id: 'fro', initials: 'FR', name: 'Francesca Rossi',   bg: '#7a3aed' },
  { id: 'sze', initials: 'SZ', name: 'Sara Zanetti',      bg: '#0a7ea4' },
];

const HF_TASKS = [
  { wbs: '1',   name: 'Discovery & Setup',     level: 0, start: 0,  dur: 8,  effort: 100, status: 'done',     pct: 100, ppl: ['abe', 'gpi'],         parent: true },
  { wbs: '1.1', name: 'Kickoff stakeholder',   level: 1, start: 0,  dur: 2,  effort: 50,  status: 'done',     pct: 100, ppl: ['abe'] },
  { wbs: '1.2', name: 'Audit sistemi esistenti', level: 1, start: 1, dur: 5, effort: 80,  status: 'done',     pct: 100, ppl: ['gpi'],                crit: true },
  { wbs: '1.3', name: 'Approvazione brief',    level: 1, start: 7,  dur: 0,  effort: 0,   status: 'done',     pct: 100, ppl: ['abe'], milestone: true, crit: true },
  { wbs: '2',   name: 'Design & Architettura', level: 0, start: 7,  dur: 14, effort: 100, status: 'progress', pct: 60,  ppl: ['mlu', 'fro'],         parent: true },
  { wbs: '2.1', name: 'Wireframes',            level: 1, start: 7,  dur: 6,  effort: 100, status: 'progress', pct: 90,  ppl: ['mlu'],                crit: true },
  { wbs: '2.2', name: 'Sistema componenti',    level: 1, start: 9,  dur: 8,  effort: 60,  status: 'progress', pct: 40,  ppl: ['fro', 'sze'] },
  { wbs: '2.3', name: 'Architettura tecnica',  level: 1, start: 11, dur: 7,  effort: 80,  status: 'progress', pct: 30,  ppl: ['gpi'],                crit: true },
  { wbs: '3',   name: 'Sviluppo MVP',          level: 0, start: 18, dur: 22, effort: 100, status: 'todo',     pct: 0,   ppl: ['gpi','mlu','fro'],    parent: true },
  { wbs: '3.1', name: 'Backend core',          level: 1, start: 18, dur: 12, effort: 100, status: 'todo',     pct: 0,   ppl: ['gpi'],                crit: true },
  { wbs: '3.2', name: 'Frontend shell',        level: 1, start: 18, dur: 10, effort: 100, status: 'todo',     pct: 0,   ppl: ['mlu', 'fro'] },
  { wbs: '3.3', name: 'Integrazione API',      level: 1, start: 28, dur: 6,  effort: 100, status: 'todo',     pct: 0,   ppl: ['gpi', 'mlu'],         crit: true },
  { wbs: '3.4', name: 'QA & bugfix',           level: 1, start: 34, dur: 6,  effort: 80,  status: 'todo',     pct: 0,   ppl: ['fro', 'sze'],         crit: true },
  { wbs: '4',   name: 'Lancio',                level: 0, start: 40, dur: 0,  effort: 0,   status: 'todo',     pct: 0,   ppl: ['abe'], milestone: true, crit: true },
];

const HFAvatar = ({ id, size = 22, ring = true }) => {
  const p = HF_PEOPLE.find(x => x.id === id);
  if (!p) return null;
  return (
    <span className="hf-avatar" style={{
      width: size, height: size, fontSize: size * 0.42, background: p.bg,
      borderWidth: ring ? 1.5 : 0,
    }}>{p.initials}</span>
  );
};

const HFAvatarStack = ({ ids, size = 22, max = 3 }) => (
  <span style={{ display: 'inline-flex' }}>
    {ids.slice(0, max).map((id, i) => (
      <span key={id} style={{ marginLeft: i === 0 ? 0 : -7, position: 'relative', zIndex: max - i }}>
        <HFAvatar id={id} size={size} />
      </span>
    ))}
    {ids.length > max && (
      <span style={{
        marginLeft: -7,
        width: size, height: size, borderRadius: '50%',
        background: 'var(--hf-bg-3)', color: 'var(--hf-text-2)',
        fontSize: size * 0.42, fontWeight: 600,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        border: '1.5px solid var(--hf-bg)',
      }}>+{ids.length - max}</span>
    )}
  </span>
);

const HFIcon = ({ name, size = 14, stroke = 1.6, color = 'currentColor' }) => {
  const paths = {
    chevronDown: 'M4 6l4 4 4-4',
    chevronRight: 'M6 4l4 4-4 4',
    plus: 'M8 3v10M3 8h10',
    search: 'M11 11l3 3M7 12a5 5 0 1 1 0-10 5 5 0 0 1 0 10z',
    filter: 'M2 4h12M4 8h8M6 12h4',
    settings: 'M8 1v2M8 13v2M3.05 3.05l1.41 1.41M11.54 11.54l1.41 1.41M1 8h2M13 8h2M3.05 12.95l1.41-1.41M11.54 4.46l1.41-1.41',
    today: 'M3 4h10v9H3zM3 7h10M6 2v3M10 2v3',
    flag: 'M3 13V2l8 3-3 3 3 3z',
    bolt: 'M9 1L3 9h4l-1 6 6-8H8z',
    download: 'M8 1v9M4 7l4 4 4-4M2 14h12',
    share: 'M5 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM11 14a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM7.5 7l3 3M7.5 5l3-3',
    moreH: 'M3 8h.01M8 8h.01M13 8h.01',
    close: 'M3 3l10 10M13 3L3 13',
    grip: 'M5 4h.01M5 8h.01M5 12h.01M11 4h.01M11 8h.01M11 12h.01',
    user: 'M8 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 15c0-3 3-5 6-5s6 2 6 5',
    calendar: 'M3 4h10v9H3zM3 7h10M6 2v3M10 2v3',
    link: 'M6 9l4-4M5 6L3 8a2 2 0 0 0 3 3l1-1M9 11l2-2a2 2 0 0 0-3-3l-1 1',
  };
  const isDot = paths[name]?.includes('.01');
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name] || paths.plus} fill={isDot ? color : 'none'} stroke={isDot ? 'none' : color} strokeWidth={isDot ? 0 : stroke} />
    </svg>
  );
};

const HFBtn = ({ children, variant = '', size = '', icon, onClick, style = {} }) => (
  <button className={`hf-btn ${variant} ${size}`} onClick={onClick} style={style}>
    {icon && <HFIcon name={icon} />}
    {children}
  </button>
);

const HFChip = ({ children, variant = '', dot, style = {} }) => (
  <span className={`hf-chip ${variant}`} style={style}>
    {dot && <span className="hf-dot" style={{ background: dot }} />}
    {children}
  </span>
);

const StatusDot = ({ status }) => {
  const map = {
    done: { color: 'var(--hf-text-3)', label: 'Done' },
    progress: { color: 'var(--hf-accent)', label: 'In progress' },
    todo: { color: 'var(--hf-text-4)', label: 'Not started' },
    blocked: { color: 'var(--hf-crit)', label: 'Blocked' },
  };
  return <span className="hf-dot" style={{ background: map[status]?.color || 'var(--hf-text-4)' }} />;
};

Object.assign(window, { HF_PEOPLE, HF_TASKS, HFAvatar, HFAvatarStack, HFIcon, HFBtn, HFChip, StatusDot });
