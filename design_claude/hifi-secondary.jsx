/* Hi-fi secondary screens — task editor (slide-over) and new project flow */

const HFTaskEditor = () => (
  <div className="hf" style={{ width: 460, height: 740, background: 'var(--hf-bg)', border: '1px solid var(--hf-line)', borderRadius: 10, boxShadow: 'var(--hf-shadow-lg)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
    {/* Header */}
    <div style={{ padding: '14px 18px 12px', borderBottom: '1px solid var(--hf-line)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: 'var(--hf-text-3)' }}>
          <span className="hf-mono">2.1</span>
          <span>·</span>
          <HFChip variant="accent">Design</HFChip>
          <HFChip variant="crit" dot="var(--hf-crit)">Critical</HFChip>
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          <HFBtn variant="ghost icon" size="sm" icon="link" />
          <HFBtn variant="ghost icon" size="sm" icon="moreH" />
          <HFBtn variant="ghost icon" size="sm" icon="close" />
        </div>
      </div>
      <input className="hf-input" defaultValue="Wireframes" style={{ fontSize: 18, fontWeight: 600, height: 32, border: 'none', padding: 0 }} />
      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
        <HFChip variant="warn" dot="var(--hf-warn)">In progress</HFChip>
        <HFChip variant="outline">90% done</HFChip>
      </div>
    </div>

    {/* Body */}
    <div style={{ flex: 1, padding: '14px 18px', overflow: 'auto' }}>
      <FieldRow label="Assignee">
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <HFChip variant="outline"><HFAvatar id="mlu" size={14} ring={false} /> Marco L. · 100%</HFChip>
          <HFChip variant="outline"><HFAvatar id="fro" size={14} ring={false} /> Francesca R. · 50%</HFChip>
          <HFBtn variant="ghost" size="sm" icon="plus" />
        </div>
      </FieldRow>

      <FieldRow label="Start date">
        <span style={{ fontSize: 13 }}>Mar 10, 2026</span>
        <HFChip variant="ok" style={{ marginLeft: 8 }}>Manual</HFChip>
        <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--hf-accent)', cursor: 'pointer' }}>Use predecessor</span>
      </FieldRow>

      <FieldRow label="Duration">
        <span style={{ fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>6d</span>
        <span style={{ fontSize: 11, color: 'var(--hf-text-3)', marginLeft: 8 }}>→ Mar 17 · 5 working days</span>
      </FieldRow>

      <FieldRow label="Effort">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}>
          <div style={{ flex: 1, position: 'relative', height: 4, background: 'var(--hf-bg-4)', borderRadius: 2 }}>
            <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '100%', background: 'var(--hf-accent)', borderRadius: 2 }} />
            <div style={{ position: 'absolute', right: -7, top: '50%', transform: 'translateY(-50%)', width: 14, height: 14, borderRadius: '50%', background: '#fff', border: '2px solid var(--hf-accent)', boxShadow: 'var(--hf-shadow)' }} />
          </div>
          <span style={{ fontSize: 12, fontWeight: 600, fontVariantNumeric: 'tabular-nums', minWidth: 36, textAlign: 'right' }}>100%</span>
        </div>
      </FieldRow>

      <FieldRow label="Predecessors">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 8px', background: 'var(--hf-bg-2)', borderRadius: 4, fontSize: 12 }}>
            <span className="hf-mono" style={{ color: 'var(--hf-text-3)' }}>1.3</span>
            <span style={{ flex: 1 }}>Approvazione brief</span>
            <HFChip>FS</HFChip>
            <span style={{ fontSize: 11, color: 'var(--hf-text-3)' }}>0d</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 8px', background: 'var(--hf-bg-2)', borderRadius: 4, fontSize: 12 }}>
            <span className="hf-mono" style={{ color: 'var(--hf-text-3)' }}>2.0</span>
            <span style={{ flex: 1 }}>Design & Architettura (parent)</span>
            <HFChip>FS</HFChip>
            <span style={{ fontSize: 11, color: 'var(--hf-text-3)' }}>+1d</span>
          </div>
          <HFBtn variant="ghost" size="sm" icon="plus" style={{ alignSelf: 'flex-start' }}>Add predecessor</HFBtn>
        </div>
      </FieldRow>

      <FieldRow label="Tags">
        <div style={{ display: 'flex', gap: 4 }}>
          <HFChip>#design</HFChip>
          <HFChip>#sprint-3</HFChip>
          <HFChip>#client-review</HFChip>
        </div>
      </FieldRow>

      <FieldRow label="Description">
        <div style={{ flex: 1, padding: 10, background: 'var(--hf-bg-2)', borderRadius: 6, fontSize: 12, color: 'var(--hf-text-2)', lineHeight: 1.5 }}>
          Allineare con stakeholder prima dei componenti. Vedi <span style={{ color: 'var(--hf-accent)' }}>link Figma</span> e thread Slack #design.
        </div>
      </FieldRow>

      <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--hf-line)' }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--hf-text-3)', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 10 }}>Activity</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <HFAvatar id="abe" size={20} ring={false} />
            <div style={{ flex: 1 }}>
              <span><b>Alessandra</b> changed progress from 70% → 90%</span>
              <div style={{ fontSize: 10, color: 'var(--hf-text-3)', marginTop: 2 }}>2 hours ago</div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <HFAvatar id="mlu" size={20} ring={false} />
            <div style={{ flex: 1 }}>
              <span><b>Marco</b> shifted dates +1 day</span>
              <div style={{ fontSize: 10, color: 'var(--hf-text-3)', marginTop: 2 }}>yesterday</div>
            </div>
          </div>
        </div>
      </div>
    </div>

    {/* Footer */}
    <div style={{ borderTop: '1px solid var(--hf-line)', padding: '10px 18px', display: 'flex', justifyContent: 'space-between', background: 'var(--hf-bg-2)' }}>
      <HFBtn variant="ghost" size="sm">Delete</HFBtn>
      <div style={{ display: 'flex', gap: 6 }}>
        <HFBtn>Cancel</HFBtn>
        <HFBtn variant="primary">Save</HFBtn>
      </div>
    </div>
  </div>
);

const FieldRow = ({ label, children }) => (
  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, padding: '8px 0', borderBottom: '1px solid var(--hf-line)' }}>
    <div style={{ width: 100, fontSize: 11, fontWeight: 500, color: 'var(--hf-text-3)', paddingTop: 4, flexShrink: 0 }}>{label}</div>
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4, minHeight: 24 }}>{children}</div>
  </div>
);

const HFNewProject = () => (
  <div className="hf" style={{ width: 720, minHeight: 580, background: 'var(--hf-bg)', border: '1px solid var(--hf-line)', borderRadius: 10, boxShadow: 'var(--hf-shadow-lg)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
    <div style={{ padding: '20px 28px 16px', borderBottom: '1px solid var(--hf-line)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div style={{ fontSize: 11, color: 'var(--hf-text-3)', fontWeight: 600, letterSpacing: 0.4, textTransform: 'uppercase' }}>Step 1 of 3</div>
          <div style={{ fontSize: 20, fontWeight: 600, marginTop: 4 }}>Create new project</div>
          <div style={{ fontSize: 13, color: 'var(--hf-text-2)', marginTop: 2 }}>Let's set up the basics — you'll add tasks next.</div>
        </div>
        <HFBtn variant="ghost icon" size="sm" icon="close" />
      </div>
      <div style={{ display: 'flex', gap: 4, marginTop: 16 }}>
        <div style={{ flex: 1, height: 3, background: 'var(--hf-accent)', borderRadius: 2 }} />
        <div style={{ flex: 1, height: 3, background: 'var(--hf-bg-4)', borderRadius: 2 }} />
        <div style={{ flex: 1, height: 3, background: 'var(--hf-bg-4)', borderRadius: 2 }} />
      </div>
    </div>

    <div style={{ padding: '20px 28px', flex: 1, display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div>
        <Lbl>Project name</Lbl>
        <input className="hf-input" placeholder="e.g. Re-platform 2026" style={{ width: '100%', height: 36, fontSize: 14, fontWeight: 500 }} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div>
          <Lbl>Client</Lbl>
          <div style={{ position: 'relative' }}>
            <input className="hf-input" placeholder="Search or create…" style={{ width: '100%', height: 36 }} defaultValue="Acme Corp" />
            <span style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--hf-text-3)' }}><HFIcon name="chevronDown" size={12} /></span>
          </div>
          <div style={{ display: 'flex', gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11, color: 'var(--hf-text-3)' }}>Recent:</span>
            <span style={{ fontSize: 11, color: 'var(--hf-accent)', cursor: 'pointer' }}>Globex</span>
            <span style={{ fontSize: 11, color: 'var(--hf-accent)', cursor: 'pointer' }}>Initech</span>
          </div>
        </div>
        <div>
          <Lbl>Category</Lbl>
          <input className="hf-input" placeholder="e.g. Sviluppo, Design" style={{ width: '100%', height: 36 }} />
        </div>
        <div>
          <Lbl>Start date</Lbl>
          <input className="hf-input" defaultValue="Mar 3, 2026" style={{ width: '100%', height: 36 }} />
        </div>
        <div>
          <Lbl>Visible weeks</Lbl>
          <div style={{ display: 'flex', gap: 4, height: 36, border: '1px solid var(--hf-line)', borderRadius: 6, padding: 3, background: 'var(--hf-bg-2)' }}>
            {[10, 26, 52].map(v => (
              <button key={v} style={{
                flex: 1, border: 'none', background: v === 26 ? 'var(--hf-bg)' : 'transparent',
                fontSize: 13, fontWeight: v === 26 ? 600 : 400,
                color: v === 26 ? 'var(--hf-text)' : 'var(--hf-text-2)',
                borderRadius: 4, boxShadow: v === 26 ? 'var(--hf-shadow)' : 'none',
                cursor: 'pointer', fontFamily: 'inherit',
              }}>{v}</button>
            ))}
          </div>
        </div>
      </div>

      <div>
        <Lbl>Start from</Lbl>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
          <StartCard icon="📄" label="Blank" sub="Empty project" />
          <StartCard icon="📋" label="Template" sub="Software · Marketing · Build" selected />
          <StartCard icon="📥" label="Import" sub="Excel · CSV · MS Project" />
        </div>
      </div>
    </div>

    <div style={{ borderTop: '1px solid var(--hf-line)', padding: '12px 28px', display: 'flex', justifyContent: 'space-between', background: 'var(--hf-bg-2)' }}>
      <HFBtn variant="ghost">Cancel</HFBtn>
      <div style={{ display: 'flex', gap: 6 }}>
        <HFBtn>Back</HFBtn>
        <HFBtn variant="primary">Continue →</HFBtn>
      </div>
    </div>
  </div>
);

const StartCard = ({ icon, label, sub, selected }) => (
  <div style={{
    border: selected ? '2px solid var(--hf-accent)' : '1px solid var(--hf-line)',
    background: selected ? 'var(--hf-accent-soft)' : 'var(--hf-bg)',
    borderRadius: 8, padding: 14, cursor: 'pointer',
    display: 'flex', flexDirection: 'column', gap: 4,
  }}>
    <div style={{ fontSize: 22 }}>{icon}</div>
    <div style={{ fontSize: 13, fontWeight: 600 }}>{label}</div>
    <div style={{ fontSize: 11, color: 'var(--hf-text-3)' }}>{sub}</div>
  </div>
);

const Lbl = ({ children }) => (
  <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--hf-text-3)', marginBottom: 6 }}>{children}</div>
);

Object.assign(window, { HFTaskEditor, HFNewProject });
