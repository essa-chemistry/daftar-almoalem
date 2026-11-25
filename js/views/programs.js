// تقارير تنفيذ البرامج: توثيق الفعاليات والأنشطة المدرسية المنفذة (الأهداف، التنفيذ، النتائج، التوصيات، الشواهد المصورة) وطباعتها PDF
import { html, useState } from '../lib.js';
import { ws, get, save, patch, audit, classes, className, workspace } from '../store.js';
import { useStore, Icon, Btn, Empty, toast, confirmDialog, openModal, ModalHead } from '../ui.js';
import { printHTML } from '../print.js';
import { fmtH } from '../plan.js';
import { todayISO, fmtShort, compressImage, escapeHTML as e, DAY_NAMES, dow } from '../utils.js';

export const PROGRAM_TYPES = ['برنامج', 'فعالية', 'نشاط صفي', 'نشاط لا صفي', 'مسابقة', 'يوم عالمي / مناسبة', 'زيارة / رحلة', 'تجربة عملية', 'ورشة عمل', 'إذاعة مدرسية', 'حملة توعوية', 'أخرى'];
const MAX_PHOTOS = 6;
const lines = t => String(t || '').split(/\n+/).map(x => x.replace(/^\s*[-•*\d.)]+\s*/, '').trim()).filter(Boolean);
const g = iso => (iso ? iso.split('-').reverse().join('/') : '');

export function programSheet(p) {
  const id = workspace()?.identity || {}; const lg = workspace()?.logos || {}; const logo = lg.ministry || lg.school;
  const sec = (t, body) => (body ? `<div class="pg-sec"><h2>${t}</h2>${body}</div>` : '');
  const list = t => { const l = lines(t); return l.length ? `<ol>${l.map(x => `<li>${e(x)}</li>`).join('')}</ol>` : ''; };
  const para = t => (String(t || '').trim() ? `<p>${e(t).replace(/\n/g, '<br>')}</p>` : '');
  const info = [['اسم البرنامج', e(p.title)], ['النوع', e(p.type || '')], ['التاريخ', p.date ? `${DAY_NAMES[dow(p.date)]} ${fmtH(p.date)}هـ <small>${g(p.date)}</small>` : ''], ['المكان', e(p.place || '')],
    ['المستهدفون', e(p.target || (p.class_id ? className(get('classes', p.class_id)) : ''))], ['عدد المستفيدين', e(p.count || '')], ['المنفذ', e(p.executor || id.teacher || '')], ['المدة', e(p.duration || '')]].filter(([, v]) => v);
  const photos = (p.photos || []).filter(Boolean);
  return `<section class="pr-page rp-page pg-page">
    <div class="rp-banner">${logo ? `<img src="${logo}" alt="">` : `<div class="rp-org"><b>${e(id.school || '')}</b><span>${e(id.admin || '')}</span></div>`}<h1>تقرير تنفيذ ${e(p.type && !/أخرى/.test(p.type) ? p.type.split(' /')[0] : 'برنامج')}</h1><div class="rp-org l"><b>${e(logo ? id.school || '' : '')}</b><span>${e(id.subject || '')}</span></div></div>
    <div class="pg-title">${e(p.title)}</div>
    <div class="pg-info">${info.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>
    ${sec('الأهداف', list(p.objectives))}
    ${sec('وصف التنفيذ والإجراءات', para(p.description))}
    ${sec('النتائج والمخرجات', list(p.outcomes))}
    ${sec('التوصيات', list(p.recommendations))}
    ${photos.length ? `<div class="pg-sec"><h2>الشواهد المصورة</h2><div class="pg-photos n${Math.min(photos.length, 6)}">${photos.map(src => `<div><img src="${src}" alt=""></div>`).join('')}</div></div>` : ''}
    <div class="rp-sign"><div><span>المعلم المنفذ</span><b>${e(p.executor || id.teacher || '')}</b></div><div><span>رائد النشاط</span><b>${e(p.supervisor || '')}</b></div><div><span>مدير المدرسة</span><b>${e(id.principal || '')}</b></div></div>
  </section>`;
}

function Editor({ p0, close }) {
  const id = workspace()?.identity || {};
  const [p, setP] = useState(p0 || { title: '', type: 'برنامج', date: todayISO(), place: '', target: '', count: '', executor: id.teacher || '', duration: '', supervisor: '', class_id: '', objectives: '', description: '', outcomes: '', recommendations: '', photos: [] });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setP(o => ({ ...o, [k]: v }));
  const F = (k, label, attrs = {}) => html`<label class=${'field' + (attrs.full ? ' full' : '')}><span>${label}</span>${attrs.rows ? html`<textarea rows=${attrs.rows} value=${p[k] || ''} placeholder=${attrs.ph || ''} onInput=${ev => set(k, ev.target.value)}></textarea>` : html`<input type=${attrs.type || 'text'} value=${p[k] || ''} placeholder=${attrs.ph || ''} onInput=${ev => set(k, ev.target.value)} />`}</label>`;
  const addPhotos = async ev => {
    const files = [...ev.target.files].slice(0, MAX_PHOTOS - (p.photos || []).length); ev.target.value = '';
    if (!files.length) return toast(`الحد ${MAX_PHOTOS} صور`, 'warn');
    setBusy(true);
    try { const out = []; for (const f of files) out.push(await compressImage(f, { maxDim: 1100, maxBytes: 160000 })); set('photos', [...(p.photos || []), ...out]); }
    catch (err) { toast('تعذرت قراءة الصورة: ' + err.message, 'err'); }
    setBusy(false);
  };
  const doSave = async (andPrint = false) => {
    if (!p.title.trim()) return toast('اكتب اسم البرنامج', 'warn');
    const row = await save('program_reports', { ...p, title: p.title.trim(), class_id: p.class_id || null });
    await audit(p0 ? 'تعديل تقرير برنامج' : 'إضافة تقرير برنامج', p.title);
    toast('حُفظ التقرير', 'ok'); close();
    if (andPrint) printHTML(programSheet(row));
  };
  return html`<${ModalHead} title=${p0 ? 'تعديل تقرير البرنامج' : 'تقرير تنفيذ برنامج جديد'} close=${close} />
    <div class="modal-body"><div class="form-grid">
      ${F('title', 'اسم البرنامج / الفعالية *', { full: true, ph: 'مثال: اليوم العالمي للكيمياء' })}
      <label class="field"><span>النوع</span><select value=${p.type} onChange=${ev => set('type', ev.target.value)}>${PROGRAM_TYPES.map(t => html`<option value=${t}>${t}</option>`)}</select></label>
      <label class="field"><span>التاريخ</span><input type="date" value=${p.date} onInput=${ev => set('date', ev.target.value)} /><small class="muted">${p.date ? fmtH(p.date) + 'هـ' : ''}</small></label>
      ${F('place', 'المكان', { ph: 'المختبر، الفصل، الساحة، مصادر التعلم…' })}
      ${F('duration', 'المدة', { ph: 'حصة واحدة، يوم كامل…' })}
      <label class="field"><span>الفصل (اختياري)</span><select value=${p.class_id || ''} onChange=${ev => set('class_id', ev.target.value)}><option value="">— متعدد / المدرسة —</option>${classes().map(c => html`<option value=${c.id}>${className(c)}</option>`)}</select></label>
      ${F('target', 'المستهدفون', { ph: 'طلاب الصف الأول الثانوي' })}
      ${F('count', 'عدد المستفيدين', { type: 'number' })}
      ${F('executor', 'المنفذ')}
      ${F('supervisor', 'رائد النشاط (اختياري)')}
      ${F('objectives', 'الأهداف (هدف في كل سطر)', { full: true, rows: 3, ph: 'تنمية مهارات العمل في المختبر\nتعزيز الاتجاه الإيجابي نحو الكيمياء' })}
      ${F('description', 'وصف التنفيذ والإجراءات', { full: true, rows: 4, ph: 'ماذا نُفّذ وكيف، بالترتيب…' })}
      ${F('outcomes', 'النتائج والمخرجات (سطر لكل نتيجة)', { full: true, rows: 3 })}
      ${F('recommendations', 'التوصيات (سطر لكل توصية)', { full: true, rows: 2 })}
      <div class="field full"><span>الشواهد المصورة (حتى ${MAX_PHOTOS} صور — تُصغَّر تلقائياً)</span>
        <div class="pg-thumbs">${(p.photos || []).map((src, i) => html`<div class="pg-thumb"><img src=${src} /><button type="button" title="حذف" onClick=${() => set('photos', p.photos.filter((_, j) => j !== i))}>×</button></div>`)}
          ${(p.photos || []).length < MAX_PHOTOS ? html`<label class="pg-add">${busy ? '…' : html`<${Icon} name="upload" /><span>إضافة صور</span>`}<input type="file" accept="image/*" multiple hidden onChange=${addPhotos} /></label>` : null}</div></div>
    </div></div>
    <div class="modal-foot"><button class="btn ghost" onClick=${close}>إلغاء</button><button class="btn" onClick=${() => doSave(false)}>حفظ</button><button class="btn primary" onClick=${() => doSave(true)}><${Icon} name="print" size=${16} /> حفظ وطباعة</button></div>`;
}
export const openProgramEditor = (p0 = null) => openModal(close => html`<${Editor} p0=${p0} close=${close} />`, { size: 'lg' });

export function ProgramsPage() {
  useStore();
  const [q, setQ] = useState(''); const [type, setType] = useState('');
  const list = ws('program_reports', p => !p.deleted).filter(p => (!type || p.type === type) && (!q || (p.title + ' ' + (p.description || '')).includes(q))).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const all = ws('program_reports', p => !p.deleted);
  const del = async p => { if (await confirmDialog({ title: 'حذف التقرير', message: p.title, okText: 'حذف', danger: true })) { await patch('program_reports', p.id, { deleted: true }); await audit('حذف تقرير برنامج', p.title); } };
  const printAll = () => printHTML(list.map(programSheet).join(''));
  return html`<div class="page">
    <div class="page-head"><div><h1>تقارير تنفيذ البرامج</h1><div class="sub">وثّق الفعاليات والأنشطة المدرسية التي نفذتها: الأهداف، التنفيذ، النتائج، التوصيات، والصور — واطبعها تقريراً PDF.</div></div>
      <div class="actions">${list.length > 1 ? html`<${Btn} onClick=${printAll}><${Icon} name="print" /> طباعة الكل (${list.length})</${Btn}>` : null}<${Btn} cls="primary" onClick=${() => openProgramEditor()}><${Icon} name="plus" /> تقرير جديد</${Btn}></div></div>
    ${all.length ? html`<div class="row" style="margin-bottom:12px;gap:8px"><div class="search" style="min-width:220px"><${Icon} name="search" size=${18} /><input placeholder="بحث في التقارير" value=${q} onInput=${ev => setQ(ev.target.value)} /></div>
      <select style="width:auto" value=${type} onChange=${ev => setType(ev.target.value)}><option value="">كل الأنواع</option>${[...new Set(all.map(p => p.type))].map(t => html`<option value=${t}>${t}</option>`)}</select>
      <span class="muted small">${all.length} تقرير</span></div>` : null}
    ${list.length ? html`<div class="pg-list">${list.map(p => html`<div class="card pg-item">
        ${(p.photos || [])[0] ? html`<img class="pg-cover" src=${p.photos[0]} />` : html`<div class="pg-cover ph"><${Icon} name="star" size=${30} /></div>`}
        <div class="grow stack" style="gap:4px"><div class="row" style="gap:6px"><span class="badge pri">${p.type}</span><span class="muted small">${fmtShort(p.date)} | ${fmtH(p.date)}هـ</span></div>
          <h3 style="margin:0">${p.title}</h3><div class="muted small">${[p.place, p.target || (p.class_id ? className(get('classes', p.class_id)) : ''), p.count ? p.count + ' مستفيد' : '', (p.photos || []).length ? (p.photos.length + ' صور') : ''].filter(Boolean).join(' • ')}</div></div>
        <div class="row" style="gap:6px"><button class="btn sm primary" onClick=${() => printHTML(programSheet(p))}><${Icon} name="print" size=${15} /> طباعة</button><button class="btn sm" onClick=${() => openProgramEditor(p)}><${Icon} name="edit" size=${15} /> تعديل</button><button class="btn sm ghost" onClick=${() => openProgramEditor({ ...p, id: undefined, created_at: undefined, title: p.title + ' (نسخة)', date: todayISO(), photos: [] })} title="نسخ كقالب لتقرير جديد">نسخ</button><button class="btn sm danger-soft" onClick=${() => del(p)}><${Icon} name="trash" size=${15} /></button></div>
      </div>`)}</div>`
    : html`<div class="card"><${Empty} icon="star" title=${all.length ? 'لا نتائج' : 'لا توجد تقارير بعد'}>${all.length ? null : html`سجّل أول برنامج نفذته، وأضف صوره، ثم اطبعه تقريراً جاهزاً للتسليم.<div class="row" style="justify-content:center;margin-top:10px"><${Btn} cls="primary" onClick=${() => openProgramEditor()}><${Icon} name="plus" /> تقرير جديد</${Btn}></div>`}</${Empty}></div>`}
  </div>`;
}
