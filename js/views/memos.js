// مذكرات خاصة لكل فصل: ملاحظات وتذكيرات منفصلة لكل فصل، والتذكيرات المستحقة تظهر في «اليوم» وفي شاشة الحصة
import { html, useState } from '../lib.js';
import { ws, get, save, patch, audit, className, workspace } from '../store.js';
import { useStore, Icon, Btn, Empty, toast, confirmDialog, formDialog } from '../ui.js';
import { printHTML } from '../print.js';
import { fmtH } from '../plan.js';
import { ClassSessionNotes } from './notes.js';
import { todayISO, fmtShort, addDays, escapeHTML as e } from '../utils.js';

export const MEMO_KIND = { note: 'ملاحظة', reminder: 'تذكير', todo: 'مهمة للفصل' };
export const memosOf = classId => ws('class_memos', m => m.class_id === classId && !m.deleted);
const isOpenReminder = m => (m.kind === 'reminder' || m.kind === 'todo') && !m.done;
// التذكيرات المستحقة (اليوم أو المتأخرة) لفصل أو لكل الفصول
export function dueMemos(classId = null, day = todayISO()) {
  return ws('class_memos', m => !m.deleted && (!classId || m.class_id === classId) && isOpenReminder(m) && m.due && m.due <= day)
    .sort((a, b) => a.due.localeCompare(b.due));
}
const dueLabel = m => { if (!m.due) return ''; const t = todayISO(); if (m.due < t) return 'متأخر'; if (m.due === t) return 'اليوم'; if (m.due === addDays(t, 1)) return 'غداً'; return fmtShort(m.due); };
const dueCls = m => (m.done ? '' : !m.due ? '' : m.due < todayISO() ? 'neg' : m.due === todayISO() ? 'warn' : 'pri');

export async function toggleDone(m) { await patch('class_memos', m.id, { done: !m.done, done_at: !m.done ? new Date().toISOString() : null }); }

export function ClassMemos({ c }) {
  useStore();
  const [text, setText] = useState(''); const [kind, setKind] = useState('note'); const [due, setDue] = useState('');
  const [filter, setFilter] = useState('all');
  const all = memosOf(c.id);
  const add = async ev => {
    ev?.preventDefault(); const t = text.trim(); if (!t) return;
    await save('class_memos', { class_id: c.id, date: todayISO(), kind, text: t, due: kind === 'note' ? null : (due || null), done: false, pinned: false });
    setText(''); setDue(''); toast(kind === 'note' ? 'حُفظت الملاحظة' : 'حُفظ التذكير', 'ok');
  };
  const edit = async m => {
    const v = await formDialog({ title: 'تعديل', okText: 'حفظ', fields: [
      { name: 'kind', label: 'النوع', type: 'select', value: m.kind, options: Object.entries(MEMO_KIND).map(([value, label]) => ({ value, label })) },
      { name: 'due', label: 'موعد التذكير', type: 'date', value: m.due || '' },
      { name: 'text', label: 'النص', type: 'textarea', value: m.text, full: true, required: true },
    ] });
    if (v) await patch('class_memos', m.id, { kind: v.kind, due: v.kind === 'note' ? null : (v.due || null), text: v.text.trim() });
  };
  const del = async m => { if (await confirmDialog({ title: 'حذف', message: m.text.slice(0, 120), okText: 'حذف', danger: true })) { await patch('class_memos', m.id, { deleted: true }); toast('حُذفت'); } };
  const shown = all.filter(m => filter === 'all' ? !m.done || m.kind === 'note' : filter === 'done' ? m.done : filter === 'open' ? isOpenReminder(m) : m.kind === filter)
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (isOpenReminder(b) ? 1 : 0) - (isOpenReminder(a) ? 1 : 0) || (a.due && b.due && isOpenReminder(a) ? a.due.localeCompare(b.due) : (b.date || '').localeCompare(a.date || '') || (b.created_at || '').localeCompare(a.created_at || '')));
  const nOpen = all.filter(isOpenReminder).length, nDue = dueMemos(c.id).length;
  const printIt = () => printHTML(`<section class="pr-page rp-page"><div class="rp-banner"><div class="rp-org"><b>${e(workspace()?.identity?.school || '')}</b></div><h1>مذكرات ${e(className(c))}</h1><div class="rp-org l"><b>${e(workspace()?.identity?.teacher || '')}</b></div></div>
    <div class="rp-sts">${shown.map((m, i) => `<div class="rp-st"><div class="rp-st-h"><span class="n">${i + 1}</span><b>${MEMO_KIND[m.kind]}${m.pinned ? ' 📌' : ''}</b><small>${fmtH(m.date)}هـ${m.due ? ' • الموعد ' + fmtH(m.due) + 'هـ' : ''}${m.done ? ' • تم' : ''}</small></div><div style="white-space:pre-wrap;font-size:10pt">${e(m.text)}</div></div>`).join('')}</div></section>`);
  return html`<div class="memos">
    <form class="card stack memo-new" onSubmit=${add}>
      <div class="row" style="gap:8px"><div class="chips">${Object.entries(MEMO_KIND).map(([k, l]) => html`<button type="button" class=${'chip' + (kind === k ? ' on' : '')} onClick=${() => setKind(k)}>${l}</button>`)}</div>
        ${kind !== 'note' ? html`<label class="row small" style="gap:6px">الموعد <input type="date" value=${due} onInput=${ev => setDue(ev.target.value)} style="width:auto" /></label>
          <div class="chips">${[['اليوم', 0], ['غداً', 1], ['بعد أسبوع', 7]].map(([l, d]) => html`<button type="button" class="chip" onClick=${() => setDue(addDays(todayISO(), d))}>${l}</button>`)}</div>` : null}</div>
      <textarea rows="3" value=${text} onInput=${ev => setText(ev.target.value)} placeholder=${kind === 'note' ? 'ملاحظة عن الفصل: مستواه، سلوكه العام، ما شُرح، ما يحتاج تعزيزاً…' : 'مثال: تذكير الفصل بإحضار كراسة العملي، تسليم مشروع، اختبار قصير…'}
        onKeyDown=${ev => { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) add(ev); }}></textarea>
      <div class="row"><span class="muted small grow">خاصة بك ولا تظهر للطلاب. ${kind !== 'note' ? 'التذكير يظهر في صفحة «اليوم» وفي شاشة حصة هذا الفصل عند موعده.' : ''}</span><${Btn} cls="primary" disabled=${!text.trim()} onClick=${add}><${Icon} name="plus" /> حفظ</${Btn}></div>
    </form>
    <div class="row" style="margin:12px 0 8px;gap:8px"><div class="chips">
      ${[['all', 'الكل'], ['note', 'الملاحظات'], ['open', `التذكيرات المفتوحة${nOpen ? ` (${nOpen})` : ''}`], ['done', 'المنجزة']].map(([k, l]) => html`<button class=${'chip' + (filter === k ? ' on' : '')} onClick=${() => setFilter(k)}>${l}</button>`)}</div>
      ${nDue ? html`<span class="badge warn">${nDue} مستحق الآن</span>` : null}<span class="grow"></span>
      ${shown.length ? html`<button class="btn sm ghost" onClick=${printIt}><${Icon} name="print" size=${15} /> طباعة</button>` : null}</div>
    ${shown.length ? html`<div class="memo-list">${shown.map(m => html`<div class=${'memo k-' + m.kind + (m.done ? ' done' : '') + (m.pinned ? ' pinned' : '')} key=${m.id}>
        ${m.kind !== 'note' ? html`<button class=${'memo-chk' + (m.done ? ' on' : '')} title=${m.done ? 'إرجاعه مفتوحاً' : 'تم'} onClick=${() => toggleDone(m)}>${m.done ? '✓' : ''}</button>` : html`<span class="memo-ic"><${Icon} name="file" size=${16} /></span>`}
        <div class="grow"><div class="memo-txt">${m.text}</div>
          <div class="row small muted" style="gap:8px;margin-top:4px"><span>${MEMO_KIND[m.kind]}</span><span>${fmtShort(m.date)} | ${fmtH(m.date).slice(5)}هـ</span>${m.due ? html`<span class=${'badge ' + dueCls(m)}>${m.done ? 'كان ' : ''}الموعد: ${dueLabel(m)}</span>` : null}</div></div>
        <div class="memo-act"><button class=${'icon-btn sm' + (m.pinned ? ' on' : '')} title=${m.pinned ? 'إلغاء التثبيت' : 'تثبيت في الأعلى'} onClick=${() => patch('class_memos', m.id, { pinned: !m.pinned })}>📌</button>
          <button class="icon-btn sm" title="تعديل" onClick=${() => edit(m)}><${Icon} name="edit" size=${15} /></button>
          <button class="icon-btn sm" title="حذف" onClick=${() => del(m)}><${Icon} name="trash" size=${15} /></button></div></div>`)}</div>`
    : html`<div class="card flat"><${Empty} icon="file" title=${filter === 'all' ? 'لا توجد مذكرات لهذا الفصل بعد' : 'لا شيء هنا'}>اكتب ملاحظة أو تذكيراً في الأعلى.</${Empty}></div>`}
    <${ClassSessionNotes} classId=${c.id} />
  </div>`;
}

// شريط تذكيرات الفصل المستحقة (في شاشة الحصة)
export function MemoBanner({ classId }) {
  useStore();
  const due = dueMemos(classId); if (!due.length) return null;
  return html`<div class="memo-banner">${due.map(m => html`<div class="row" style="gap:8px"><span>🔔</span><span class="grow"><b>${dueLabel(m) === 'متأخر' ? 'تذكير متأخر' : 'تذكير لهذا الفصل'}:</b> ${m.text}</span><button class="btn sm soft" onClick=${() => toggleDone(m)}>تم</button></div>`)}</div>`;
}
