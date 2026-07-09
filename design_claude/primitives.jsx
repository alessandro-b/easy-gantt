const SketchBox = ({ children, style = {}, className = '' }) => <div className={`wf-box-rough ${className}`} style={style}>{children}</div>;
const Squiggle = ({ style = {} }) => <div className="wf-squiggle" style={style} />;
const Avatar = ({ initials, color = '#f0efe8' }) => <span className="wf-avatar" style={{ background: color }}>{initials}</span>;
const Chip = ({ children, dot, style = {} }) => (
  <span className="wf-chip" style={style}>
    {dot && <span style={{ width: 8, height: 8, borderRadius: '50%', background: dot, border: '1px solid #1a1a1a' }} />}
    {children}
  </span>
);
const Btn = ({ children, variant = '', onClick, style = {} }) => <button className={`wf-btn ${variant}`} onClick={onClick} style={style}>{children}</button>;
const Sticky = ({ children, rotate = -1, style = {} }) => <div className="wf-sticky" style={{ transform: `rotate(${rotate}deg)`, ...style }}>{children}</div>;

const DEMO_PEOPLE = [
  { id: 'abe', initials: 'ABE', name: 'Alessandra B.', color: '#f4c9b8' },
  { id: 'gpi', initials: 'GPI', name: 'Giovanni P.', color: '#cde0f4' },
  { id: 'mlu', initials: 'MLU', name: 'Marco L.', color: '#d9e8c8' },
  { id: 'fro', initials: 'FRO', name: 'Francesca R.', color: '#f4d9c8' },
  { id: 'sze', initials: 'SZE', name: 'Sara Z.', color: '#e8d4f0' },
];

const DEMO_TASKS = [
  { wbs: '1', name: 'Discovery & Setup', level: 0, start: 0, dur: 8, effort: 100, status: 'done', pct: 100, ppl: ['abe', 'gpi'], parent: true },
  { wbs: '1.1', name: 'Kickoff stakeholder', level: 1, start: 0, dur: 2, effort: 50, status: 'done', pct: 100, ppl: ['abe'] },
  { wbs: '1.2', name: 'Audit sistemi esistenti', level: 1, start: 1, dur: 5, effort: 80, status: 'done', pct: 100, ppl: ['gpi'], crit: true },
  { wbs: '1.3', name: 'Approvazione brief', level: 1, start: 7, dur: 0, effort: 0, status: 'done', pct: 100, ppl: ['abe'], milestone: true, crit: true },
  { wbs: '2', name: 'Design & Architettura', level: 0, start: 7, dur: 14, effort: 100, status: 'progress', pct: 60, ppl: ['mlu', 'fro'], parent: true },
  { wbs: '2.1', name: 'Wireframes', level: 1, start: 7, dur: 6, effort: 100, status: 'progress', pct: 90, ppl: ['mlu'], crit: true },
  { wbs: '2.2', name: 'Sistema componenti', level: 1, start: 9, dur: 8, effort: 60, status: 'progress', pct: 40, ppl: ['fro', 'sze'] },
  { wbs: '2.3', name: 'Architettura tecnica', level: 1, start: 11, dur: 7, effort: 80, status: 'progress', pct: 30, ppl: ['gpi'], crit: true },
  { wbs: '3', name: 'Sviluppo MVP', level: 0, start: 18, dur: 22, effort: 100, status: 'todo', pct: 0, ppl: ['gpi','mlu','fro'], parent: true },
  { wbs: '3.1', name: 'Backend core', level: 1, start: 18, dur: 12, effort: 100, status: 'todo', pct: 0, ppl: ['gpi'], crit: true },
  { wbs: '3.2', name: 'Frontend shell', level: 1, start: 18, dur: 10, effort: 100, status: 'todo', pct: 0, ppl: ['mlu', 'fro'] },
  { wbs: '3.3', name: 'Integrazione API', level: 1, start: 28, dur: 6, effort: 100, status: 'todo', pct: 0, ppl: ['gpi', 'mlu'], crit: true },
  { wbs: '3.4', name: 'QA & bugfix', level: 1, start: 34, dur: 6, effort: 80, status: 'todo', pct: 0, ppl: ['fro', 'sze'], crit: true },
  { wbs: '4', name: 'Lancio', level: 0, start: 40, dur: 0, effort: 0, status: 'todo', pct: 0, ppl: ['abe'], milestone: true, crit: true },
];

Object.assign(window, { SketchBox, Squiggle, Avatar, Chip, Btn, Sticky, DEMO_PEOPLE, DEMO_TASKS });
