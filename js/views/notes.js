// ملاحظات الحصة (زر «ملاحظة» في شاشة الحصة): الإضافة بالكتابة أو الإملاء الصوتي، وعرضها في الحصة وفي صفحة الفصل
import { html, useState, useEffect, useRef } from '../lib.js';
import { all, get, save, purge, roster } from '../store.js';
import { useStore, Icon, Btn, openModal, ModalHead, toast, confirmDialog } from '../ui.js';
import { todayISO, fmtShort } from '../utils.js';
import { fmtH } from '../plan.js';
import { NOTE_KINDS } from '../defaults.js';

export function quickNote(session, studentId, note = null) {
  openModal(close => html`<${NoteDialog} session=${session} studentId=${studentId} note=${note} close=${close} />`, { size: 'sm' });
}

function NoteDialog({ session, studentId, note, close }) {
  const [text, setText] = useState(note?.text || ''); const [kind, setKind] = useState(note?.kind || 'general');
  const [who, setWho] = useState(note ? (note.student_id || '') : (studentId || ''));
  const [rec, setRec] = useState(false); const recRef = useRef(null);
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const list = session ? roster(session.class_id, session.date) : [];
  const [live, setLive] = useState('');
  const ERR = {
    'no-speech': 'لم يصل صوت إلى الميكروفون. تأكد أن الميكروفون الصحيح مختار (أيقونة الميكروفون في شريط العنوان) وغير مكتوم، وتكلّم مباشرة بعد الضغط.',
    'audio-capture': 'لا يوجد ميكروفون متصل بهذا الجهاز، أو أن جهازاً آخر يستخدمه.',
    'not-allowed': 'المتصفح لا يسمح باستخدام الميكروفون: اضغط أيقونة القفل/الميكروفون بجانب عنوان الموقع واختر «السماح»، ثم أعد المحاولة.',
    'service-not-allowed': 'المتصفح لا يسمح بخدمة الإملاء هنا. جرّب Chrome أو Edge.',
    network: 'الإملاء يحتاج اتصالاً بالإنترنت (يعالَج الصوت عبر خدمة المتصفح). تحقق من الاتصال.',
    'language-not-supported': 'العربية غير مدعومة للإملاء في هذا المتصفح. جرّب Chrome.',
  };
  const mic = () => {
    if (rec) { recRef.current?.stop(); return; }
    const r = new SR(); r.lang = 'ar-SA'; r.interimResults = true; r.continuous = true; r.maxAlternatives = 1;
    r.onresult = ev => {
      let fin = '', mid = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) { const t = ev.results[i][0].transcript; if (ev.results[i].isFinal) fin += t + ' '; else mid += t; }
      if (fin.trim()) setText(v => (v ? v.trimEnd() + ' ' : '') + fin.trim());
      setLive(mid);
    };
    r.onend = () => { setRec(false); setLive(''); };
    r.onerror = e => { setRec(false); setLive(''); if (e.error === 'aborted') return; toast(ERR[e.error] || 'تعذر التعرف على الصوت: ' + (e.error || ''), 'warn', 6000); };
    recRef.current = r;
    try { r.start(); setRec(true); } catch { toast('تعذر بدء الإملاء — أعد المحاولة', 'warn'); }
  };
  useEffect(() => () => recRef.current?.stop(), []);
  const saveNote = async () => {
    recRef.current?.stop();
    if (!text.trim()) return toast('اكتب الملاحظة أولاً', 'warn');
    await save('notes', { ...(note || {}), student_id: who || null, session_id: note?.session_id ?? session?.id ?? null, class_id: note?.class_id ?? session?.class_id ?? null, date: note?.date || session?.date || todayISO(), kind, text: text.trim() });
    toast(note ? 'عُدّلت الملاحظة' : who ? 'حُفظت — تجدها هنا أسفل أزرار الحصة، وفي بطاقة الطالب (تبويب «ملاحظات خاصة»)' : 'حُفظت — تجدها هنا أسفل أزرار الحصة، وفي صفحة الفصل (تبويب «المذكرات»)', 'ok', 3500); close();
  };
  return html`<${ModalHead} title=${note ? 'تعديل الملاحظة' : 'ملاحظة سريعة'} close=${close} />
    <div class="modal-body stack">
      <label class="field"><span>مرتبطة بـ</span><select value=${who} onChange=${e => setWho(e.target.value)}><option value="">الحصة كلها</option>${list.map(x => html`<option value=${x.student.id}>${x.student.full_name}</option>`)}</select></label>
      <div class="chips">${Object.entries(NOTE_KINDS).map(([k, v]) => html`<button class=${'chip' + (kind === k ? ' on' : '')} onClick=${() => setKind(k)}>${v}</button>`)}</div>
      <label class="field"><span>النص (خاص بالمعلم ولا يظهر للطالب)</span><textarea rows="4" value=${text} onInput=${e => setText(e.target.value)} autofocus placeholder=${rec ? 'تكلّم الآن… سيظهر كلامك هنا نصاً' : ''}></textarea></label>
      ${rec ? html`<div class="dict-live"><span class="dict-dot"></span>${live || 'أستمع… تكلّم الآن'}</div>` : null}
      ${SR ? html`<button class=${'btn ' + (rec ? 'danger' : 'soft')} onClick=${mic}><${Icon} name="mic" /> ${rec ? 'إيقاف الإملاء' : 'إملاء صوتي — تكلّم ويُكتب كلامك'}</button>
        <p class="muted small" style="margin:0">الإملاء يحوّل صوتك إلى نص داخل المربع، ولا يُحفظ ملف صوتي. راجع النص ثم اضغط «حفظ».</p>`
      : html`<p class="muted small">الإملاء الصوتي غير مدعوم في هذا المتصفح (يعمل في Chrome وEdge وSafari). يمكنك استخدام ميكروفون لوحة مفاتيح الجوال.</p>`}
    </div>
    <div class="modal-foot"><button class="btn ghost" onClick=${close}>إلغاء</button><${Btn} cls="primary" onClick=${saveNote}>حفظ</${Btn}></div>`;
}

const whoName = n => n.student_id ? (get('students', n.student_id)?.full_name || 'طالب') : 'الحصة كلها';
const sortNotes = list => list.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.created_at || '').localeCompare(a.created_at || ''));
async function delNote(n) { if (await confirmDialog({ title: 'حذف الملاحظة', message: n.text.slice(0, 160), danger: true, okText: 'حذف' })) { await purge('notes', [n.id]); toast('حُذفت'); } }

function NoteRow({ n, session, showDate = false }) {
  return html`<div class="snote">
    <div class="grow"><div class="row small" style="gap:6px"><b>${whoName(n)}</b>${n.kind && n.kind !== 'general' ? html`<span class="badge">${NOTE_KINDS[n.kind]}</span>` : null}
      ${showDate ? html`<span class="muted">${fmtShort(n.date)} | ${fmtH(n.date).slice(5)}هـ${get('sessions', n.session_id)?.period ? ` • الحصة ${get('sessions', n.session_id).period}` : ''}</span>` : null}</div>
      <div class="snote-t">${n.text}</div></div>
    <button class="icon-btn sm" title="تعديل" onClick=${() => quickNote(session || get('sessions', n.session_id), null, n)}><${Icon} name="edit" size=${15} /></button>
    <button class="icon-btn sm" title="حذف" onClick=${() => delNote(n)}><${Icon} name="trash" size=${15} /></button></div>`;
}

export const sessionNotes = sessionId => all('notes', n => n.session_id === sessionId && !n.deleted);

// في شاشة الحصة: ملاحظات هذه الحصة
export function SessionNotes({ s }) {
  useStore();
  const [open, setOpen] = useState(true);
  const list = sortNotes(sessionNotes(s.id)); if (!list.length) return null;
  return html`<div class="card snotes">
    <button class="snotes-h" onClick=${() => setOpen(!open)}><${Icon} name="note" size=${16} /> <b>ملاحظات هذه الحصة (${list.length})</b><span class="grow"></span><span class="muted small">${open ? 'إخفاء' : 'عرض'}</span></button>
    ${open ? list.map(n => html`<${NoteRow} key=${n.id} n=${n} session=${s} />`) : null}</div>`;
}

// في صفحة الفصل (تبويب المذكرات): كل ملاحظات الحصص
export function ClassSessionNotes({ classId }) {
  useStore();
  const [f, setF] = useState('all'); const [lim, setLim] = useState(30);
  const allN = sortNotes(all('notes', n => n.class_id === classId && n.session_id && !n.deleted));
  if (!allN.length) return null;
  const shown = allN.filter(n => f === 'all' || (f === 'class' ? !n.student_id : !!n.student_id));
  return html`<div class="card" style="margin-top:14px"><div class="row" style="gap:8px;margin-bottom:8px"><h2 style="margin:0">ملاحظات الحصص <span class="muted small">(من زر «ملاحظة» أثناء الحصة)</span></h2><span class="grow"></span>
      <div class="chips">${[['all', `الكل (${allN.length})`], ['class', 'عن الحصة'], ['stu', 'عن طلاب']].map(([k, l]) => html`<button class=${'chip' + (f === k ? ' on' : '')} onClick=${() => setF(k)}>${l}</button>`)}</div></div>
    ${shown.slice(0, lim).map(n => html`<${NoteRow} key=${n.id} n=${n} showDate=${true} />`)}
    ${shown.length > lim ? html`<button class="btn sm ghost block" onClick=${() => setLim(lim + 30)}>عرض المزيد (${shown.length - lim})</button>` : null}</div>`;
}
