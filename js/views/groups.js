// تقسيم الصف إلى مجموعات / فرق عمل: عشوائي، متوازن حسب المستوى، أو متجانس؛ مع قائد، وحفظ، وعرض على الشاشة، وطباعة
import { html, useState } from '../lib.js';
import { ws, get, save, patch, audit, roster, className, workspace, findSession, sessionAttendance } from '../store.js';
import { useStore, Icon, Btn, Empty, toast, confirmDialog, openModal, ModalHead } from '../ui.js';
import { gradeStudent } from '../gradeutil.js';
import { currentTerm } from '../calendar.js';
import { printHTML } from '../print.js';
import { formatName } from '../display.js';
import { fmtH } from '../plan.js';
import { todayISO, fmtShort, escapeHTML as e } from '../utils.js';

const NAMES = {
  num: { label: 'أرقام', list: n => Array.from({ length: n }, (_, i) => `المجموعة ${i + 1}`) },
  elements: { label: 'عناصر كيميائية', list: n => ['الهيدروجين', 'الهيليوم', 'الليثيوم', 'الكربون', 'النيتروجين', 'الأكسجين', 'الفلور', 'النيون', 'الصوديوم', 'المغنيسيوم', 'الألومنيوم', 'السيليكون', 'الفوسفور', 'الكبريت', 'الكلور', 'الأرجون', 'البوتاسيوم', 'الكالسيوم', 'الحديد', 'النحاس'].slice(0, n).concat(Array.from({ length: Math.max(0, n - 20) }, (_, i) => `المجموعة ${21 + i}`)) },
  colors: { label: 'ألوان', list: n => ['الأحمر', 'الأزرق', 'الأخضر', 'الأصفر', 'البرتقالي', 'البنفسجي', 'الفيروزي', 'الوردي', 'البني', 'الرمادي'].map(c => `الفريق ${c}`).slice(0, n).concat(Array.from({ length: Math.max(0, n - 10) }, (_, i) => `الفريق ${11 + i}`)) },
};
const METHOD = { random: 'عشوائي', balanced: 'متوازن (كل مجموعة فيها مستويات مختلفة)', similar: 'متجانس (مستويات متقاربة معاً)' };
const LEADER = { best: 'الأعلى درجة', random: 'عشوائي', none: 'بدون قائد' };
const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

function scores(c) {
  const term = currentTerm(workspace(), todayISO()) || 1; const m = new Map();
  for (const x of roster(c.id)) { let p = null; try { const g = gradeStudent(x.student.id, c.id, term); if (g) { const max = g.categories.reduce((a, k) => a + (+k.weight || 0), 0) || 40; p = g.total / max * 100; } } catch { p = null; } m.set(x.student.id, p); }
  return m;
}
export function makeGroups({ ids, count, method, leader, names, sc }) {
  const n = Math.max(1, Math.min(count, ids.length || 1));
  const groups = NAMES[names].list(n).map(name => ({ name, members: [], leader: null }));
  const byScore = shuffle(ids).sort((a, b) => (sc.get(b) ?? -1) - (sc.get(a) ?? -1));
  if (method === 'random') shuffle(ids).forEach((id, i) => groups[i % n].members.push(id));
  else if (method === 'balanced') byScore.forEach((id, i) => { const r = Math.floor(i / n); const k = i % n; groups[r % 2 ? n - 1 - k : k].members.push(id); }); // توزيع ثعباني
  else { const size = Math.ceil(ids.length / n); byScore.forEach((id, i) => groups[Math.min(n - 1, Math.floor(i / size))].members.push(id)); }
  for (const g of groups) {
    g.members = shuffle(g.members);
    if (leader === 'best') g.leader = [...g.members].sort((a, b) => (sc.get(b) ?? -1) - (sc.get(a) ?? -1))[0] || null;
    else if (leader === 'random') g.leader = g.members[0] || null;
    if (g.leader) g.members = [g.leader, ...g.members.filter(x => x !== g.leader)];
  }
  return groups;
}
const avgOf = (g, sc) => { const v = g.members.map(id => sc.get(id)).filter(x => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
const nm = id => formatName(get('students', id)?.full_name || '', 3);

function groupsSheet(c, set) {
  return `<section class="pr-page rp-page"><div class="rp-banner"><div class="rp-org"><b>${e(workspace()?.identity?.school || '')}</b><span>${e(workspace()?.identity?.subject || '')}</span></div><h1>${e(set.title || 'مجموعات العمل')}</h1><div class="rp-org l"><b>${e(className(c))}</b><span>${fmtH(set.date || todayISO())}هـ</span></div></div>
    <div class="gp-print">${set.groups.map((g, i) => `<div class="gp-card"><div class="gp-h"><b>${e(g.name)}</b><small>${g.members.length} طلاب</small></div><ol>${g.members.map(id => `<li>${e(nm(id))}${id === g.leader ? ' <span class="ld">★ القائد</span>' : ''}</li>`).join('')}</ol><div class="gp-task">المهمة / الدور: ........................................</div></div>`).join('')}</div>
    <div class="rp-note">${e(set.method ? 'طريقة التقسيم: ' + METHOD[set.method] : '')}</div></section>`;
}
function Projector({ c, set, close }) {
  return html`<${ModalHead} title=${`${set.title || 'المجموعات'} — ${className(c)}`} close=${close} />
    <div class="modal-body"><div class="gp-proj">${set.groups.map((g, i) => html`<div class=${'gp-pcard c' + (i % 8)}><h3>${g.name}</h3><ol>${g.members.map(id => html`<li>${nm(id)}${id === g.leader ? html` <span class="ld">★</span>` : null}</li>`)}</ol></div>`)}</div></div>`;
}

export function GroupsTab({ c }) {
  useStore();
  const ros = roster(c.id);
  const today = todayISO(); const s = findSession(c.id, today, null);
  const absentToday = new Set(s ? [...sessionAttendance(s.id).entries()].filter(([, a]) => a.status?.startsWith('absent')).map(([id]) => id) : []);
  const [mode, setMode] = useState('count'); const [num, setNum] = useState(Math.min(6, Math.max(2, Math.round(ros.length / 5))));
  const [method, setMethod] = useState('balanced'); const [leader, setLeader] = useState('best'); const [names, setNames] = useState('num');
  const [skipAbs, setSkipAbs] = useState(true);
  const [cur, setCur] = useState(null); const [moving, setMoving] = useState(null);
  const sets = ws('group_sets', g => g.class_id === c.id && !g.deleted).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  const ids = ros.map(x => x.student.id).filter(id => !(skipAbs && absentToday.has(id)));
  const count = mode === 'count' ? +num : Math.ceil(ids.length / Math.max(1, +num));
  const sc = scores(c);
  const gen = () => setCur({ title: '', date: today, method, groups: makeGroups({ ids, count, method, leader, names, sc }) });
  const saveSet = async () => {
    const title = cur.title || `مجموعات ${fmtShort(today)}`;
    const row = await save('group_sets', { ...(cur.id ? get('group_sets', cur.id) : {}), class_id: c.id, date: cur.date || today, title, method: cur.method, groups: cur.groups });
    setCur({ ...cur, id: row.id, title }); await audit('حفظ مجموعات', `${className(c)}: ${title} (${cur.groups.length} مجموعة)`); toast('حُفظت المجموعات', 'ok');
  };
  const moveTo = (id, gi) => { const groups = cur.groups.map(g => ({ ...g, members: g.members.filter(x => x !== id), leader: g.leader === id ? null : g.leader })); groups[gi].members.push(id); setCur({ ...cur, groups }); setMoving(null); };
  const setLeaderOf = (gi, id) => { const groups = cur.groups.map((g, i) => (i === gi ? { ...g, leader: id, members: [id, ...g.members.filter(x => x !== id)] } : g)); setCur({ ...cur, groups }); };
  const project = set => openModal(close => html`<${Projector} c=${c} set=${set} close=${close} />`, { size: 'xl' });
  if (!ros.length) return html`<div class="card"><${Empty} icon="users" title="لا يوجد طلاب في الفصل" /></div>`;
  return html`<div class="groups">
    <div class="card stack">
      <div class="form-grid gp-opts">
        <label class="field"><span>التقسيم حسب</span><div class="row" style="gap:6px"><select value=${mode} onChange=${ev => setMode(ev.target.value)} style="width:auto"><option value="count">عدد المجموعات</option><option value="size">عدد الطلاب في كل مجموعة</option></select><input type="number" min="1" max=${ids.length} value=${num} onInput=${ev => setNum(ev.target.value)} style="width:80px;text-align:center" /></div></label>
        <label class="field"><span>طريقة التوزيع</span><select value=${method} onChange=${ev => setMethod(ev.target.value)}>${Object.entries(METHOD).map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select></label>
        <label class="field"><span>قائد المجموعة</span><select value=${leader} onChange=${ev => setLeader(ev.target.value)}>${Object.entries(LEADER).map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select></label>
        <label class="field"><span>أسماء المجموعات</span><select value=${names} onChange=${ev => setNames(ev.target.value)}>${Object.entries(NAMES).map(([k, v]) => html`<option value=${k}>${v.label}</option>`)}</select></label>
      </div>
      <div class="row"><label class="check small"><input type="checkbox" checked=${skipAbs} onChange=${ev => setSkipAbs(ev.target.checked)} disabled=${!absentToday.size} /> استبعاد الغائبين اليوم ${absentToday.size ? `(${absentToday.size})` : '(لا غياب مسجل اليوم)'}</label>
        <span class="muted small grow">${ids.length} طالب ← ${count} مجموعات، كل مجموعة ${Math.floor(ids.length / count)}${ids.length % count ? '–' + Math.ceil(ids.length / count) : ''} طلاب. ${method !== 'random' ? 'المستوى من الدرجة الأدائية الحالية.' : ''}</span>
        <${Btn} cls="primary lg" onClick=${gen}><${Icon} name="shuffle" /> ${cur ? 'إعادة التوزيع' : 'وزّع الطلاب'}</${Btn}></div>
    </div>
    ${cur ? html`<div class="card" style="margin-top:12px">
      <div class="row" style="gap:8px;margin-bottom:10px"><input class="grow" placeholder=${`عنوان (مثال: نشاط المختبر — ${fmtShort(today)})`} value=${cur.title} onInput=${ev => setCur({ ...cur, title: ev.target.value })} style="max-width:420px" />
        <span class="grow"></span>
        <button class="btn" onClick=${() => project(cur)}><${Icon} name="screen" size=${16} /> عرض على الشاشة</button>
        <button class="btn" onClick=${() => printHTML(groupsSheet(c, cur))}><${Icon} name="print" size=${16} /> طباعة</button>
        <${Btn} cls="primary" onClick=${saveSet}><${Icon} name="check" /> ${cur.id ? 'حفظ التعديل' : 'حفظ'}</${Btn}></div>
      ${moving ? html`<div class="notice small" style="margin-bottom:8px">اختر المجموعة التي تنقل إليها <b>${nm(moving)}</b> — <a href="javascript:void 0" onClick=${() => setMoving(null)}>إلغاء</a></div>` : html`<p class="muted small" style="margin:0 0 8px">اضغط اسم طالب لنقله إلى مجموعة أخرى، وزر ★ لجعله قائد المجموعة.</p>`}
      <div class="gp-grid">${cur.groups.map((g, gi) => { const a = avgOf(g, sc); return html`<div class=${'gp-card c' + (gi % 8) + (moving ? ' target' : '')} onClick=${() => moving && moveTo(moving, gi)}>
        <div class="gp-h"><b>${g.name}</b><small>${g.members.length} طلاب${a != null ? ` • متوسط ${a}%` : ''}</small></div>
        <ol>${g.members.map(id => html`<li class=${moving === id ? 'mv' : ''}><button class="lnk" onClick=${ev => { ev.stopPropagation(); setMoving(moving === id ? null : id); }}>${nm(id)}</button>
          <button class=${'ld-btn' + (g.leader === id ? ' on' : '')} title="قائد المجموعة" onClick=${ev => { ev.stopPropagation(); setLeaderOf(gi, id); }}>★</button></li>`)}</ol></div>`; })}</div>
    </div>` : null}
    ${sets.length ? html`<div class="card" style="margin-top:12px"><h2 style="margin:0 0 8px">المجموعات المحفوظة</h2>
      ${sets.map(set => html`<div class="tl-item"><span class="grow"><b>${set.title}</b><div class="small muted">${fmtShort(set.date)} • ${set.groups.length} مجموعات • ${METHOD[set.method] || ''}</div></span>
        <button class="btn sm" onClick=${() => setCur({ ...set })}>فتح</button><button class="btn sm ghost" onClick=${() => project(set)}><${Icon} name="screen" size=${15} /></button><button class="btn sm ghost" onClick=${() => printHTML(groupsSheet(c, set))}><${Icon} name="print" size=${15} /></button>
        <button class="btn sm danger-soft" onClick=${async () => { if (await confirmDialog({ title: 'حذف المجموعات', message: set.title, okText: 'حذف', danger: true })) { await patch('group_sets', set.id, { deleted: true }); if (cur?.id === set.id) setCur(null); } }}><${Icon} name="trash" size=${15} /></button></div>`)}</div>` : null}
  </div>`;
}
