(function () {
  'use strict';
  var C = window.ScheduleCore, KEY = 'schoolSchedule.full.v2', BACKUP = KEY + '.backup';
  var icons = {
    calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 11h18M8 15h.01M12 15h.01M16 15h.01M8 18h.01M12 18h.01"/>',
    classes:'<path d="m3 8 9-5 9 5-9 5-9-5Zm2 2v7l7 4 7-4v-7M12 13v8"/>',
    users:'<circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 4v3"/>',
    swap:'<path d="M3 7h17m-5-5 5 5-5 5M21 17H4m5-5-5 5 5 5"/>',
    settings:'<path d="m9 3-.6 2.1-2.1 1L4 5.8 2.5 8.4 4 10v3l-1.5 1.6L4 17.2l2.3-.3 2.1 1L9 20h3l.6-2.1 2.1-1 2.3.3 1.5-2.6L17 13v-3l1.5-1.6L17 5.8l-2.3.3-2.1-1L12 3H9Z"/><circle cx="10.5" cy="11.5" r="3"/>',
    cloud:'<path d="M7 18a5 5 0 0 1-1-9.9 6.5 6.5 0 0 1 12.7-1A5.5 5.5 0 0 1 18 18H7Z"/>',
    shield:'<path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3Z"/><path d="m8 12 3 3 5-6"/>',
    printer:'<path d="M7 8V3h10v5M7 17H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-3"/><path d="M7 14h10v7H7zM18 11h.01"/>',
    spark:'<path d="m12 3 2.7 6.3L21 12l-6.3 2.7L12 21l-2.7-6.3L3 12l6.3-2.7L12 3ZM20 2v4m-2-2h4"/>',
    plus:'<path d="M12 4v16M4 12h16"/>',
    grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    edit:'<path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15l-1 6Z"/>',
    check:'<path d="m5 12 4 4L20 5"/>',
    close:'<path d="m6 6 12 12M6 18 18 6"/>',
    more:'<circle cx="4" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="20" cy="12" r="1"/>',
    download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
    upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 17v4h16v-4"/>',
    folder:'<path d="M3 7V4h7l3 3h8v13H3V7Z"/>',
    undo:'<path d="M4 10h10a6 6 0 1 1-4 11M4 10l5-5M4 10l5 5"/>',
    info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
    search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
    trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
    book:'<path d="M4 3h13a3 3 0 0 1 3 3v15H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3ZM3 17h17M8 7h7M8 11h5"/>',
    clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
  };
  var tabNames = {result:'Расписание', classes:'Классы', teachers:'Учителя', subs:'Отмены и окна', settings:'Настройки', sync:'Синхронизация'};
  var state = {tab:'result', mode:'class', item:'', layout:matchMedia('(max-width:700px)').matches ? 'day' : 'week', day:0, edit:false, selected:null, className:'', busy:false};
  var lastStored = null;
  var D = C.fresh(), undoSnapshot = null, toastTimer, damaged = null, saveFailed = false, worker = null, epoch = 0, editorHandler = null, sb = null, syncBusy = false;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function icon(n, cls) { return '<svg' + (cls ? ' class="' + cls + '"' : '') + ' viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (icons[n] || icons.calendar) + '</svg>'; }
  function renderIcons() { document.querySelectorAll('[data-icon]').forEach(function (el) { el.innerHTML = icon(el.dataset.icon); }); }
  function attr(s) { return esc(s); }
  function subjectStyle(s) {
    var palettes = [['#edf3ff','#93b0e1'],['#fff4e2','#e8c480'],['#ecf6f1','#91c7ad'],['#f2effb','#b3a4da'],['#fff0ef','#e3a5a1'],['#edf7f8','#91bec8']];
    var h = 0; Array.from(String(s)).forEach(function (c) { h = (h * 31 + c.codePointAt(0)) >>> 0; }); var p = palettes[h % palettes.length];
    return '--lesson-bg:' + p[0] + ';--lesson-line:' + p[1];
  }
  function dayChecks(selected, group) { return C.SHORT.map(function (s, i) { return '<label class="day-check"><input type="checkbox" name="' + group + '" value="' + i + '" ' + (selected.includes(i) ? 'checked' : '') + '><span>' + s + '</span></label>'; }).join(''); }
  function dayBadges(selected) { return '<div class="day-badges">' + C.SHORT.map(function (s, i) { return '<span class="day-badge' + (selected.includes(i) ? ' active' : '') + '">' + s + '</span>'; }).join('') + '</div>'; }
  function empty(title, text, action, label, symbol, extra) { return '<div class="empty-state"><div class="empty-art">' + icon(symbol || 'calendar') + '</div><h2>' + title + '</h2><p>' + text + '</p><div class="button-row"><button class="button primary" data-action="' + action + '">' + icon('plus') + label + '</button>' + (extra || '') + '</div></div>'; }
  function notice(text, kind) { return '<div class="notice ' + (kind || '') + '">' + icon('info') + '<p>' + esc(text) + '</p></div>'; }
  function load() {
    try {
      var saved = localStorage.getItem(KEY); lastStored = saved;
      if (saved) { try { D = C.normalize(JSON.parse(saved)); } catch (e) { damaged = saved; $('startupNotice').innerHTML = '<div class="notice error">' + icon('info') + '<div><p>Не удалось прочитать сохранённые данные: ' + esc(e.message) + ' Исходная копия не удалена. Скачайте её или восстановите предыдущую версию.</p><button class="button secondary" data-action="downloadDamaged">Скачать исходные данные</button> <button class="button secondary" data-action="restoreBackup">Восстановить копию</button></div></div>'; } }
      $('sbUrl').value = localStorage.getItem('sb_url') || ''; $('sbKey').value = localStorage.getItem('sb_key') || '';
    } catch (e) { saveFailed = true; $('startupNotice').innerHTML = notice('Браузер запретил доступ к хранилищу. Можно работать и скачивать JSON, но изменения не сохранятся после закрытия страницы.', 'error'); }
    updateSaveStatus();
  }
  function updateSaveStatus() { $('saveStatus').classList.toggle('failed', saveFailed || !!damaged); $('saveStatus').innerHTML = '<span class="status-dot"></span>' + (saveFailed ? 'Не сохранено — скачайте JSON' : damaged ? 'Ошибка чтения данных' : 'Сохранено на устройстве'); }
  function toast(message, error, undo) {
    clearTimeout(toastTimer); $('toast').className = 'toast' + (error ? ' error' : ''); $('toast').innerHTML = '<p>' + esc(message) + '</p>' + (undo ? '<button data-action="undo">Отменить</button>' : '<button data-action="dismissToast" aria-label="Закрыть сообщение">' + icon('close') + '</button>'); $('toast').hidden = false;
    toastTimer = setTimeout(function () { $('toast').hidden = true; }, error ? 14000 : undo ? 11000 : 6500);
  }
  function cancelGeneration() { epoch++; if (worker) worker.terminate(); worker = null; state.busy = false; }
  function persist() {
    try {
      if (damaged) localStorage.setItem(KEY + '.damaged', damaged);
      localStorage.setItem(KEY, JSON.stringify(D)); lastStored = JSON.stringify(D); saveFailed = false; damaged = null; $('startupNotice').innerHTML = '';
    } catch (e) { saveFailed = true; toast('Изменения доступны в этой вкладке, но браузер не смог их сохранить. Скачайте резервную копию JSON.', true); }
    updateSaveStatus();
  }
  function commit(next, options) {
    var opt = options || {};
    try {
      var currentStored = localStorage.getItem(KEY);
      if (currentStored !== lastStored) throw new Error('Данные изменены в другой вкладке. Обновите страницу перед сохранением. Текущую версию можно скачать в JSON.');
    } catch (error) { if (error.message.includes('другой вкладке')) throw error; }
    if (opt.invalidate) next.raw = null;
    next = C.normalize(next);
    if (!opt.noUndo) undoSnapshot = C.clone(D);
    try { if (!damaged) localStorage.setItem(BACKUP, JSON.stringify(D)); } catch (e) { /* Main save has priority over a second backup. */ }
    cancelGeneration(); next.revision = D.revision + 1; next.updated_at = new Date().toISOString(); D = next;
    state.selected = null; state.edit = false; persist(); render();
    if (opt.message && !saveFailed) toast(opt.message, false, !opt.noUndo);
  }
  function goTab(tab) {
    state.tab = tabNames[tab] ? tab : 'result'; state.selected = null;
    document.querySelectorAll('.screen').forEach(function (s) { s.hidden = s.id !== 'screen-' + state.tab; });
    document.querySelectorAll('[data-tab]').forEach(function (b) { var active = b.dataset.tab === state.tab; b.classList.toggle('active', active); if (active) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    document.querySelector('.mobile-nav [data-action="more"]').classList.toggle('active', state.tab === 'settings' || state.tab === 'sync');
    $('breadcrumbName').textContent = tabNames[state.tab];
    if (location.hash !== '#' + state.tab) history.replaceState(null, '', '#' + state.tab);
    render();
  }
  function render() {
    $('classesBadge').textContent = D.classes.length; $('teachersBadge').textContent = D.teachers.length;
    if (state.tab === 'result') renderSchedule();
    else if (state.tab === 'classes') renderClasses();
    else if (state.tab === 'teachers') renderTeachers();
    else if (state.tab === 'subs') renderSubs();
    else if (state.tab === 'settings') { $('settingsDays').innerHTML = dayChecks(D.days, 'defaultDay'); $('maxPerDay').value = D.max_per_day; }
    document.querySelectorAll('.generate-button').forEach(function (b) { b.disabled = state.busy; b.innerHTML = icon(state.busy ? 'clock' : 'spark', state.busy ? 'spinner' : '') + '<span>' + (state.busy ? 'Составляем…' : 'Сгенерировать') + '</span>'; });
  }
  function renderMetrics() {
    var total = D.classes.reduce(function (sum, c) { return sum + c.lessons.reduce(function (s, r) { return s + r[1]; }, 0); }, 0);
    $('metrics').innerHTML = [[D.classes.length, 'классов', 'classes', 'Учебный план'], [D.teachers.length, 'учителей', 'users', 'Команда'], [total, 'уроков в неделю', 'book', C.dayUnion(D).length + ' учебных дней']].map(function (x) { return '<div class="metric"><span class="metric-icon">' + icon(x[2]) + '</span><div><strong>' + x[0] + '</strong><p>' + x[1] + '</p></div><small>' + x[3] + '</small></div>'; }).join('');
  }
  function renderSchedule() {
    renderMetrics();
    var items = state.mode === 'class' ? D.classes.map(function (c) { return c.name; }) : D.teachers.map(function (t) { return t.name; });
    if (!items.includes(state.item)) { state.item = items[0] || ''; state.selected = null; }
    $('viewItem').innerHTML = items.length ? items.map(function (n) { return '<option value="' + attr(n) + '"' + (n === state.item ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') : '<option value="">Нет данных</option>';
    $('viewItem').disabled = !items.length;
    document.querySelectorAll('[data-mode]').forEach(function (b) { b.classList.toggle('active', b.dataset.mode === state.mode); b.setAttribute('aria-pressed', String(b.dataset.mode === state.mode)); });
    document.querySelectorAll('[data-layout]').forEach(function (b) { b.classList.toggle('active', b.dataset.layout === state.layout); b.setAttribute('aria-pressed', String(b.dataset.layout === state.layout)); });
    $('scheduleNotices').innerHTML = '';
    if (state.mode === 'teacher' && !D.teachers.length) {
      $('scheduleContent').innerHTML = empty('Учителя пока не добавлены', 'Добавьте преподавателей и закрепите за ними классы и предметы.', 'addTeacher', 'Добавить учителя', 'users');
      return;
    }
    if (!D.raw || !D.raw.length) {
      $('scheduleContent').innerHTML = D.classes.length ? empty('Учебный план готов к старту', 'Добавьте предметы и учителей, затем составьте первое расписание. Все назначения будут проверены вместе.', 'generate', 'Составить расписание', 'calendar') : empty('Начнём с первого класса', 'Добавьте классы и учителей. Мы поможем разложить уроки по неделе и проверим занятость преподавателей.', 'addClass', 'Добавить класс', 'calendar', '<button class="button secondary" data-action="demo">Посмотреть пример</button>');
      return;
    }
    var raw = state.edit ? D.raw : C.applySubs(D, D.raw), errors = C.issues(D, D.raw, true), infos = C.notices(D, D.raw);
    if (!state.edit) C.issues(D, raw, false).forEach(function (e) { if (!errors.some(function (x) { return x.text === e.text; })) errors.push(e); });
    var cr = raw.find(function (r) { return r.name === state.item; }), teacherView = state.mode === 'teacher' ? C.teacherGrid(D, raw, state.item) : null;
    var wd = state.mode === 'class' ? (cr ? cr.wd : []) : teacherView.wd;
    if (!wd.includes(state.day)) state.day = wd[0];
    var title = state.mode === 'class' ? 'Класс ' + state.item : state.item;
    var sub = state.mode === 'class' ? 'План занятий на учебную неделю' : 'Уроки с сохранением их номеров';
    var html = '<div class="schedule-heading"><div><h2>' + esc(title) + '</h2><p>' + sub + '</p></div><div class="schedule-sub-actions">' + (!errors.length ? '<span class="check-label">' + icon('check') + 'Без пересечений</span>' : '') + '<button class="icon-button mobile-print" data-action="print" aria-label="Печать расписания">' + icon('printer') + '</button>' + (state.mode === 'class' ? '<button class="button secondary" data-action="toggleEdit">' + icon(state.edit ? 'check' : 'edit') + (state.edit ? 'Готово' : 'Изменить') + '</button>' : '') + '</div></div>';
    if (state.edit) html += '<div class="editing-note">' + (state.selected ? 'Выбран урок «' + esc(state.selected.subject) + '». Выберите другую позицию этого класса. Можно переключить день.' : 'Выберите урок, затем другую позицию: занятия поменяются местами. Пустая позиция позволит перенести урок.') + ' Отмены применятся после завершения правки и сохранятся.</div>';
    if (state.layout === 'day') html += '<div class="day-pills" aria-label="Учебные дни">' + wd.map(function (day) { return '<button data-day="' + day + '" class="' + (day === state.day ? 'active' : '') + '" aria-pressed="' + (day === state.day) + '">' + C.SHORT[day] + '</button>'; }).join('') + '</div>';
    var maxRows;
    if (state.mode === 'class') maxRows = state.edit ? D.max_per_day : Math.max(1, ...cr.days.map(function (ls) { return ls.length; }));
    else maxRows = Math.max(1, ...teacherView.days.map(function (ls) { var last = -1; ls.forEach(function (cell, i) { if (cell.length) last = i; }); return last + 1; }));
    function cell(day, slot, daily) {
      if (state.mode === 'teacher') {
        var entries = teacherView.days[wd.indexOf(day)][slot] || [];
        if (!entries.length) return daily ? '<strong>Свободный урок</strong>' : '<span class="lesson is-empty">—</span>';
        return entries.map(function (entry) { return daily ? '<strong>' + esc(entry.subject) + '</strong><small>Класс ' + esc(entry.className) + '</small>' : '<span class="lesson" style="' + subjectStyle(entry.subject) + '"><strong>' + esc(entry.subject) + '</strong><small>Класс ' + esc(entry.className) + '</small></span>'; }).join('');
      }
      var ls = cr.days[wd.indexOf(day)], subject = ls[slot], selected = state.selected && state.selected.day === day && state.selected.slot === slot;
      var teacher = C.teacherFor(D, cr.name, subject).map(function (t) { return t.name; }).join(', ');
      var label = subject === C.WINDOW ? 'Окно' : subject || (state.edit ? (state.selected ? 'Перенести сюда' : 'Свободная позиция') : 'Нет урока');
      if (daily) return '<strong>' + esc(label) + '</strong>' + (subject && subject !== C.WINDOW ? '<small>' + esc(teacher || 'Учитель не назначен') + '</small>' : '');
      return '<button type="button" class="lesson' + (!subject ? ' is-empty' : subject === C.WINDOW ? ' is-window' : '') + (selected ? ' selected' : '') + '"' + (!state.edit ? ' disabled' : '') + ' data-cell-day="' + day + '" data-cell-slot="' + slot + '" style="' + subjectStyle(subject) + '" aria-label="' + attr(C.DAYS[day] + ', урок ' + (slot + 1) + ': ' + label) + '"><strong>' + esc(label) + '</strong>' + (subject && subject !== C.WINDOW ? '<small>' + esc(teacher || 'Без учителя') + '</small>' : '') + '</button>';
    }
    if (state.layout === 'week') {
      html += '<div class="schedule-scroll' + (state.edit ? ' edit-mode' : '') + '"><table class="schedule-table"><thead><tr><th>№</th>' + wd.map(function (day) { return '<th>' + C.SHORT[day] + '<span>' + C.DAYS[day] + '</span></th>'; }).join('') + '</tr></thead><tbody>';
      for (var slot = 0; slot < maxRows; slot++) html += '<tr><td class="number">' + String(slot + 1).padStart(2, '0') + '</td>' + wd.map(function (day) { return '<td>' + cell(day, slot, false) + '</td>'; }).join('') + '</tr>';
      html += '</tbody></table></div>';
    } else {
      var dailyRows = state.mode === 'class' && !state.edit ? Math.max(1, cr.days[wd.indexOf(state.day)].length) : maxRows;
      html += '<div class="day-list">';
      for (var k = 0; k < dailyRows; k++) {
        var isEmpty = state.mode === 'class' ? !cr.days[wd.indexOf(state.day)][k] : !(teacherView.days[wd.indexOf(state.day)][k] || []).length;
        var isSelected = state.selected && state.selected.day === state.day && state.selected.slot === k;
        html += '<div class="day-lesson' + (isEmpty ? ' empty' : '') + (isSelected ? ' selected' : '') + '"><span class="lesson-number">' + (k + 1) + '</span><button class="day-lesson-main" ' + (!state.edit || state.mode !== 'class' ? 'disabled ' : '') + 'data-cell-day="' + state.day + '" data-cell-slot="' + k + '">' + cell(state.day, k, true) + '</button>' + (state.edit ? '<span style="color:#98a7bf">' + icon('swap') + '</span>' : '') + '</div>';
      }
      html += '</div>';
    }
    html += '<div class="schedule-footer"><span>' + icon('clock') + (state.edit ? 'Редактирование основного расписания' : 'Повторяющаяся учебная неделя') + '</span><span>' + (D.subs.length ? 'Активных отмен: ' + D.subs.length : 'Без отмен уроков') + '</span></div>';
    $('scheduleContent').innerHTML = html;
    if (errors.length) $('scheduleNotices').innerHTML += '<div class="notice error">' + icon('info') + '<details open><summary>Нужно исправить: ' + errors.length + '</summary><ul>' + errors.slice(0, 30).map(function (e) { return '<li>' + esc(e.text) + '</li>'; }).join('') + '</ul></details></div>';
    if (infos.length) $('scheduleNotices').innerHTML += '<div class="notice">' + icon('info') + '<details><summary>Пожелания и назначения: ' + infos.length + '</summary><ul>' + infos.slice(0, 50).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul></details></div>';
  }
  function renderClasses() {
    if (!D.classes.length) { $('classesContent').innerHTML = '<div class="card">' + empty('Каждому классу — свой план', 'Укажите название, учебные дни и количество уроков каждого предмета в неделю.', 'addClass', 'Добавить класс', 'classes') + '</div>'; return; }
    if (!D.classes.some(function (c) { return c.name === state.className; })) state.className = D.classes[0].name;
    var c = D.classes.find(function (x) { return x.name === state.className; }), ci = D.classes.indexOf(c), total = c.lessons.reduce(function (s, r) { return s + r[1]; }, 0);
    var html = '<div class="class-chips">' + D.classes.map(function (x, i) { return '<button data-class-index="' + i + '" class="' + (x === c ? 'active' : '') + '" aria-pressed="' + (x === c) + '">' + esc(x.name) + '</button>'; }).join('') + '</div><div class="class-layout"><div class="card class-detail"><div class="card-header"><h2>Класс ' + esc(c.name) + '</h2><div class="button-row"><button class="icon-button" data-action="editClass" data-index="' + ci + '" aria-label="Изменить класс">' + icon('edit') + '</button><button class="icon-button" data-action="deleteClass" data-index="' + ci + '" aria-label="Удалить класс">' + icon('trash') + '</button></div></div><p class="section-label">УЧЕБНЫЕ ДНИ</p>' + dayBadges(c.days) + '<p class="section-label">УРОКОВ В НЕДЕЛЮ</p>';
    html += c.lessons.length ? c.lessons.map(function (r, i) { return '<div class="subject-row"><span class="subject-name"><span class="subject-dot" style="' + subjectStyle(r[0]) + '"></span>' + esc(r[0]) + '</span><div class="stepper"><button data-action="lessonCount" data-index="' + ci + '" data-subject="' + i + '" data-delta="-1" aria-label="Уменьшить число уроков ' + attr(r[0]) + '">−</button><span>' + r[1] + '</span><button data-action="lessonCount" data-index="' + ci + '" data-subject="' + i + '" data-delta="1" aria-label="Увеличить число уроков ' + attr(r[0]) + '">+</button></div></div>'; }).join('') : '<p class="field-help">Добавьте предметы, чтобы составить расписание.</p>';
    html += '<button class="button secondary" style="width:100%;margin-top:20px" data-action="editClass" data-index="' + ci + '">' + icon('plus') + 'Предметы и учебный план</button></div><aside class="class-aside"><div class="card summary-card"><h3>План класса</h3><div class="summary-row"><span>Учебных дней</span><strong>' + c.days.length + '</strong></div><div class="summary-row"><span>Предметов</span><strong>' + c.lessons.length + '</strong></div><div class="summary-row"><span>Уроков в неделю</span><strong>' + total + '</strong></div><div class="summary-row"><span>Доступно позиций</span><strong>' + (c.days.length * D.max_per_day) + '</strong></div><button class="button secondary" data-tab="result">Открыть расписание</button></div><div class="soft-card">' + icon('spark') + '<h3>Сначала план — затем неделя</h3><p>Назначьте учителей на предметы и классы. Генератор учтёт их общую нагрузку и проверит совпадения уроков.</p></div></aside></div>';
    if (total > c.days.length * D.max_per_day) html += notice('В учебном плане больше уроков, чем доступных позиций. Уменьшите нагрузку или добавьте учебные дни.', 'error');
    $('classesContent').innerHTML = html;
  }
  function renderTeachers() {
    var q = C.key($('teacherSearch').value), ts = D.teachers.map(function (t, i) { return {t:t, i:i}; }).filter(function (r) { return C.key(r.t.name + ' ' + r.t.subjects.join(' ')).includes(q); });
    if (!D.teachers.length) { $('teachersContent').innerHTML = '<div class="card span-all">' + empty('Соберём команду', 'Добавьте учителей, их предметы и классы. Укажите дневную нагрузку и предпочтительные дни.', 'addTeacher', 'Добавить учителя', 'users') + '</div>'; return; }
    if (!ts.length) { $('teachersContent').innerHTML = '<p class="field-help">По вашему запросу никого не найдено.</p>'; return; }
    $('teachersContent').innerHTML = ts.map(function (r) {
      var t = r.t, initials = t.name.split(/\s+/).slice(0, 2).map(function (s) { return s[0]; }).join('');
      return '<article class="card teacher-card"><div class="teacher-top"><span class="avatar">' + esc(initials) + '</span><div class="teacher-name"><h2>' + esc(t.name) + '</h2><p>' + esc(t.subjects.join(' · ') || 'Предметы не указаны') + '</p></div><button class="icon-button" data-action="editTeacher" data-index="' + r.i + '" aria-label="Изменить учителя ' + attr(t.name) + '">' + icon('edit') + '</button></div><div class="pills">' + (t.classes.map(function (n) { return '<span class="pill">' + esc(n) + '</span>'; }).join('') || '<span class="field-help">Классы не назначены</span>') + '</div><div class="teacher-meta">' + icon('book') + 'До ' + t.max_hours + ' уроков в день</div><p class="section-label" style="margin-top:15px">ПРЕДПОЧТИТЕЛЬНЫЕ ДНИ</p><div class="teacher-bottom">' + dayBadges(t.pref_days) + '<button class="delete-link" data-action="deleteTeacher" data-index="' + r.i + '">Удалить</button></div></article>';
    }).join('');
  }
  function renderSubs() {
    $('subsContent').innerHTML = D.subs.length ? D.subs.map(function (s, i) { return '<article class="card sub-card"><span class="sub-icon">' + icon(s.mode === 'window' ? 'clock' : 'swap') + '</span><div class="sub-copy"><h3>' + esc(s.teacher) + '</h3><p>' + C.DAYS[s.day] + ' · ' + (s.lesson ? 'урок ' + s.lesson : 'весь день') + ' · ' + (s.mode === 'window' ? 'Обозначить окно' : 'Отменить уроки') + '</p></div><button class="icon-button" data-action="deleteSub" data-index="' + i + '" aria-label="Удалить отмену">' + icon('trash') + '</button></article>'; }).join('') : '<div class="card">' + empty('Неделя без изменений', 'Если учитель отсутствует, отмените его уроки или обозначьте свободные окна. Основной план сохранится.', 'addSub', 'Добавить отмену', 'swap') + '</div>';
  }
  function openEditor(title, body, handler, submitLabel) {
    editorHandler = handler;
    $('editorContent').innerHTML = '<div class="dialog-header"><h2 id="dialogTitle">' + esc(title) + '</h2><button class="icon-button" type="button" data-action="closeDialog" aria-label="Закрыть">' + icon('close') + '</button></div><div class="dialog-body"><div id="formError" class="form-error" role="alert" hidden></div>' + body + '</div><div class="dialog-footer"><button type="button" class="button secondary" data-action="closeDialog">Отмена</button>' + (handler ? '<button type="submit" class="button blue">' + esc(submitLabel || 'Сохранить') + '</button>' : '') + '</div>';
    $('editor').showModal();
    var field = $('editorContent').querySelector('.dialog-body input:not([type=checkbox]), .dialog-body select');
    if (field) field.focus();
  }
  function closeEditor() { $('editor').close(); editorHandler = null; }
  function checked(fd, name) { return fd.getAll(name).map(Number); }
  function classEditor(index) {
    var c = index === undefined ? {name:'', days:D.days.slice(), lessons:[]} : D.classes[index];
    openEditor(index === undefined ? 'Новый класс' : 'Класс ' + c.name, '<label class="field">Название класса<input name="name" value="' + attr(c.name) + '" placeholder="Например, 9А" maxlength="120" required></label><fieldset><legend>Учебные дни</legend><div class="day-checks">' + dayChecks(c.days, 'classDay') + '</div></fieldset><label class="field">Предметы и уроки в неделю<textarea name="lessons" rows="7" placeholder="Математика: 5&#10;Русский язык: 4">' + esc(c.lessons.map(function (r) { return r[0] + ': ' + r[1]; }).join('\n')) + '</textarea></label><p class="field-help">Один предмет на строку: название и количество через двоеточие. После изменения учебного плана расписание нужно составить заново.</p>', function (fd) {
      var next = C.clone(D), nc = {name:String(fd.get('name')).trim(), days:checked(fd, 'classDay'), lessons:C.parseLessons(String(fd.get('lessons')))};
      if (index === undefined) next.classes.push(nc);
      else { var old = next.classes[index].name; next.classes[index] = nc; next.teachers.forEach(function (t) { t.classes = t.classes.map(function (n) { return n === old ? nc.name : n; }); }); }
      commit(next, {invalidate:true, message:'Учебный план сохранён. Можно составить расписание.'}); state.className = nc.name; closeEditor(); goTab('classes');
    });
  }
  function teacherEditor(index) {
    var t = index === undefined ? {name:'', subjects:[], classes:[], max_hours:4, pref_days:D.days.slice()} : D.teachers[index];
    openEditor(index === undefined ? 'Новый учитель' : 'Изменить учителя', '<label class="field">ФИО<input name="name" value="' + attr(t.name) + '" maxlength="120" placeholder="Имя и фамилия" required></label><label class="field">Предметы через запятую<input name="subjects" value="' + attr(t.subjects.join(', ')) + '" placeholder="Математика, Физика" required></label><label class="field">Максимум уроков в день<input name="max" type="number" min="1" max="10" value="' + t.max_hours + '" required></label><fieldset><legend>Классы</legend><div class="checkbox-grid">' + (D.classes.map(function (c) { return '<label class="checkbox-chip"><input type="checkbox" name="teacherClass" value="' + attr(c.name) + '"' + (t.classes.includes(c.name) ? ' checked' : '') + '>' + esc(c.name) + '</label>'; }).join('') || '<p class="field-help">Сначала добавьте классы.</p>') + '</div></fieldset><fieldset><legend>Предпочтительные дни</legend><div class="day-checks">' + dayChecks(t.pref_days, 'teacherDay') + '</div></fieldset><p class="field-help">Названия предметов должны совпадать с учебным планом класса. Для каждого предмета одного класса назначьте только одного учителя. Расписание потребуется составить заново.</p>', function (fd) {
      var next = C.clone(D), nt = {name:String(fd.get('name')).trim(), subjects:String(fd.get('subjects')).split(',').map(function (s) { return s.trim(); }).filter(Boolean), classes:fd.getAll('teacherClass'), max_hours:Number(fd.get('max')), pref_days:checked(fd, 'teacherDay')};
      if (!nt.subjects.length) throw new Error('Укажите хотя бы один предмет.');
      if (index === undefined) next.teachers.push(nt);
      else { var old = next.teachers[index].name; next.teachers[index] = nt; next.subs.forEach(function (s) { if (s.teacher === old) s.teacher = nt.name; }); }
      commit(next, {invalidate:true, message:'Учитель сохранён. Назначения обновлены.'}); closeEditor(); goTab('teachers');
    });
  }
  function subEditor() {
    if (!D.teachers.length || !D.classes.length) { toast('Сначала добавьте классы и учителей.'); return; }
    openEditor('Отмена уроков', '<label class="field">Учитель<select name="teacher">' + D.teachers.map(function (t) { return '<option>' + esc(t.name) + '</option>'; }).join('') + '</select></label><label class="field">День недели<select name="day">' + C.DAYS.map(function (n, i) { return '<option value="' + i + '">' + n + '</option>'; }).join('') + '</select></label><label class="field">Урок<select name="lesson"><option value="0">Весь день</option>' + Array.from({length:D.max_per_day}, function (_, i) { return '<option value="' + (i + 1) + '">Урок ' + (i + 1) + '</option>'; }).join('') + '</select></label><label class="field">Что сделать<select name="mode"><option value="remove">Отменить уроки</option><option value="window">Обозначить окно</option></select></label><p class="field-help">Уроки других учителей сохранят свои номера. Отмену можно удалить в любой момент — исходные уроки восстановятся.</p>', function (fd) {
      var next = C.clone(D); next.subs.push({teacher:String(fd.get('teacher')), day:Number(fd.get('day')), lesson:Number(fd.get('lesson')), mode:String(fd.get('mode'))}); commit(next, {message:'Изменение добавлено. Основное расписание сохранено.'}); closeEditor(); goTab('subs');
    }, 'Добавить');
  }
  function generate() {
    if (state.busy) return;
    if (!D.classes.length) { classEditor(); return; }
    state.busy = true; state.edit = false; state.selected = null; var currentEpoch = ++epoch, snapshot = C.clone(D); render();
    function finish(message) {
      if (epoch !== currentEpoch) return;
      if (worker) worker.terminate(); worker = null; state.busy = false;
      if (!message.ok) { render(); toast(message.error, true); return; }
      var next = C.clone(D); next.raw = message.result.raw; commit(next, {message:'Расписание готово. Пересечений учителей и превышений нагрузки нет.'}); goTab('result');
    }
    function fallback() { if (epoch !== currentEpoch) return; setTimeout(function () { try { finish({ok:true, result:C.generate(snapshot, {timeoutMs:1800})}); } catch (e) { finish({ok:false, error:e.message}); } }, 40); }
    if (typeof Worker !== 'undefined' && location.protocol !== 'file:') {
      try {
        worker = new Worker('assets/worker.js'); worker.onmessage = function (e) { finish(e.data); };
        worker.onerror = function (e) { e.preventDefault(); if (worker) worker.terminate(); worker = null; fallback(); };
        worker.postMessage(snapshot);
        setTimeout(function () { if (epoch === currentEpoch && state.busy) { if (worker) worker.terminate(); worker = null; finish({ok:false,error:'Генерация заняла слишком много времени. Прежнее расписание сохранено. Попробуйте снова.'}); } }, 10000);
      } catch (e) { fallback(); }
    } else fallback();
  }
  function cellClick(day, slot) {
    if (!state.edit || state.mode !== 'class' || !D.raw) return;
    var cr = D.raw.find(function (r) { return r.name === state.item; });
    if (!state.selected) { var subject = cr.days[cr.wd.indexOf(day)][slot]; if (!subject || subject === C.WINDOW) return; state.selected = {day:day,slot:slot,subject:subject}; renderSchedule(); return; }
    if (state.selected.day === day && state.selected.slot === slot) { state.selected = null; renderSchedule(); return; }
    try {
      var next = C.clone(D); next.raw = C.moveLesson(D, D.raw, state.item, state.selected.day, state.selected.slot, day, slot);
      commit(next, {message:'Урок перенесён. Конфликты проверены, отмены сохранены.'}); state.edit = true; renderSchedule();
    } catch (e) { state.selected = null; renderSchedule(); toast(e.message, true); }
  }
  function download(text, filename, type) {
    if (window.AndroidBridge && typeof window.AndroidBridge.saveFile === 'function') { window.AndroidBridge.saveFile(filename, type || 'application/json', text); return; }
    var url = URL.createObjectURL(new Blob([text], {type:type || 'application/json;charset=utf-8'})), a = document.createElement('a'); a.href = url; a.download = filename; a.hidden = true; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
  }
  function printSchedule() {
    if (!D.raw) { toast('Сначала составьте расписание.'); return; }
    var raw = C.applySubs(D, D.raw), errors = C.issues(D, raw, false);
    if (errors.length) { toast('Перед печатью исправьте ошибки расписания.', true); return; }
    $('printArea').innerHTML = raw.map(function (r) {
      var max = Math.max(1, ...r.days.map(function (ls) { return ls.length; }));
      return '<section class="print-sheet"><h1>Расписание школы</h1><h2>Класс ' + esc(r.name) + '</h2><table><thead><tr><th>№</th>' + r.wd.map(function (day) { return '<th>' + C.DAYS[day] + '</th>'; }).join('') + '</tr></thead><tbody>' + Array.from({length:max}, function (_, i) { return '<tr><td>' + (i + 1) + '</td>' + r.days.map(function (ls) { return '<td>' + esc(ls[i] === C.WINDOW ? 'Окно' : ls[i] || '—') + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table><p>Классный руководитель: ______________________ &nbsp; Дата: ______________</p></section>';
    }).join('');
    if (window.AndroidBridge && typeof window.AndroidBridge.printSchedule === 'function') window.AndroidBridge.printSchedule();
    else window.print();
  }
  function confirmAction(title, text, callback, label) { openEditor(title, '<p>' + esc(text) + '</p>', function () { callback(); closeEditor(); }, label || 'Продолжить'); }
  var actions = {
    addClass:function () { classEditor(); }, editClass:function (el) { classEditor(Number(el.dataset.index)); },
    deleteClass:function (el) { var i = Number(el.dataset.index); confirmAction('Удалить класс?', 'Класс ' + D.classes[i].name + ' будет удалён из учебного плана и назначений учителей. Расписание потребуется составить заново.', function () { var next = C.clone(D), n = next.classes.splice(i, 1)[0].name; next.teachers.forEach(function (t) { t.classes = t.classes.filter(function (x) { return x !== n; }); }); commit(next, {invalidate:true, message:'Класс удалён.'}); }, 'Удалить'); },
    lessonCount:function (el) { var next = C.clone(D), row = next.classes[Number(el.dataset.index)].lessons[Number(el.dataset.subject)], count = row[1] + Number(el.dataset.delta); if (count < 1 || count > 70) { toast('Количество уроков — от 1 до 70. Удалить предмет можно в редакторе класса.'); return; } row[1] = count; commit(next, {invalidate:true, message:'Количество уроков обновлено. Составьте расписание заново.'}); },
    addTeacher:function () { teacherEditor(); }, editTeacher:function (el) { teacherEditor(Number(el.dataset.index)); },
    deleteTeacher:function (el) { var i = Number(el.dataset.index); confirmAction('Удалить учителя?', 'Учитель ' + D.teachers[i].name + ' и его отмены уроков будут удалены. Расписание потребуется составить заново.', function () { var next = C.clone(D), n = next.teachers.splice(i, 1)[0].name; next.subs = next.subs.filter(function (s) { return s.teacher !== n; }); commit(next, {invalidate:true, message:'Учитель удалён.'}); }, 'Удалить'); },
    addSub:subEditor, deleteSub:function (el) { var next = C.clone(D); next.subs.splice(Number(el.dataset.index), 1); commit(next, {message:'Отмена удалена. Уроки восстановлены.'}); },
    generate:generate, print:printSchedule,
    toggleEdit:function () { state.edit = !state.edit; state.selected = null; renderSchedule(); },
    export:function () { download(JSON.stringify(D, null, 2), 'schedule_data.json'); },
    import:function () { if (window.AndroidBridge && typeof window.AndroidBridge.importFile === 'function') window.AndroidBridge.importFile(); else $('importFile').click(); },
    demo:function () { function apply() { var next = C.demoData(); next.raw = C.generate(next).raw; commit(next, {message:'Загружен пример с тремя классами и четырьмя учителями.'}); goTab('result'); } if (D.classes.length || D.teachers.length) confirmAction('Загрузить пример?', 'Текущие данные будут заменены демонстрационными. Сначала скачайте JSON, если хотите сохранить их отдельно.', apply, 'Загрузить пример'); else apply(); },
    reset:function () { confirmAction('Очистить все данные?', 'Будут удалены все классы, учителя, отмены и расписание на этом устройстве. Облачная копия останется доступна.', function () { commit(C.fresh(), {message:'Данные очищены.'}); }, 'Очистить'); },
    undo:function () { if (undoSnapshot) { var previous = undoSnapshot; undoSnapshot = null; commit(previous, {noUndo:true, message:'Предыдущее состояние восстановлено.'}); } },
    restoreBackup:function () { try { var text = localStorage.getItem(BACKUP); if (!text) throw new Error('Предыдущей резервной копии пока нет.'); var previous = C.normalize(JSON.parse(text)); confirmAction('Восстановить копию?', 'Предыдущая сохранённая версия заменит текущие данные.', function () { commit(previous, {message:'Предыдущая копия восстановлена.'}); }); } catch (e) { toast(e.message, true); } },
    downloadDamaged:function () { if (damaged) download(damaged, 'schedule_original.json'); },
    closeDialog:closeEditor, dismissToast:function () { $('toast').hidden = true; },
    more:function () { openEditor('Ещё', '<div class="menu-grid"><button type="button" class="button secondary" data-tab="settings">' + icon('settings') + 'Настройки и резервные копии</button><button type="button" class="button secondary" data-tab="sync">' + icon('cloud') + 'Синхронизация</button><button type="button" class="button secondary" data-action="export">' + icon('download') + 'Скачать JSON</button></div>', null); },
    signup:function () { authenticate(true); }, signout:async function () { if (!sb) return; await cloudTask(async function () { var r = await sb.auth.signOut(); if (r.error) throw r.error; $('password').value = ''; $('syncStatus').textContent = 'Вы вышли из аккаунта.'; }); },
    cloudPull:function () { cloudTransfer(false); }, cloudPush:function () { cloudTransfer(true); }
  };
  document.addEventListener('click', function (event) {
    var el = event.target.closest('button'); if (!el || el.disabled) return;
    try {
      if (el.dataset.tab) { closeEditor(); goTab(el.dataset.tab); return; }
      if (el.dataset.action && actions[el.dataset.action]) { actions[el.dataset.action](el); return; }
      if (el.dataset.mode) { state.mode = el.dataset.mode; state.item = ''; state.edit = false; state.selected = null; renderSchedule(); }
      else if (el.dataset.layout) { state.layout = el.dataset.layout; renderSchedule(); }
      else if (el.dataset.day !== undefined) { state.day = Number(el.dataset.day); renderSchedule(); }
      else if (el.dataset.classIndex !== undefined) { state.className = D.classes[Number(el.dataset.classIndex)].name; renderClasses(); }
      else if (el.dataset.cellDay !== undefined) cellClick(Number(el.dataset.cellDay), Number(el.dataset.cellSlot));
    } catch (e) { toast(e.message, true); }
  });
  $('viewItem').addEventListener('change', function () { state.item = this.value; state.selected = null; renderSchedule(); });
  $('teacherSearch').addEventListener('input', renderTeachers);
  $('editorForm').addEventListener('submit', function (e) { e.preventDefault(); if (!editorHandler) return; try { editorHandler(new FormData(this)); } catch (error) { $('formError').hidden = false; $('formError').textContent = error.message; $('formError').scrollIntoView({block:'nearest'}); } });
  $('settingsForm').addEventListener('submit', function (e) { e.preventDefault(); try { var fd = new FormData(this), next = C.clone(D), changed = next.max_per_day !== Number(fd.get('max')); next.days = checked(fd, 'defaultDay'); next.max_per_day = Number(fd.get('max')); commit(next, {invalidate:changed, message:changed ? 'Лимит изменён. Составьте расписание заново.' : 'Настройки сохранены.'}); } catch (error) { toast(error.message, true); } });
  function importText(text) {
    if (text.length > 5000000) throw new Error('Файл слишком большой. Максимальный размер — 5 МБ.');
    var next = C.normalize(JSON.parse(text.replace(/^\uFEFF/, '')));
    confirmAction('Открыть файл данных?', 'В файле: классов — ' + next.classes.length + ', учителей — ' + next.teachers.length + '. Текущие данные будут заменены.', function () { commit(next, {message:'Данные загружены. Можно продолжать работу.'}); });
  }
  $('importFile').addEventListener('change', async function () { var f = this.files[0]; if (!f) return; try { if (f.size > 5000000) throw new Error('Файл слишком большой. Максимальный размер — 5 МБ.'); importText(await f.text()); } catch (e) { toast('Не удалось открыть файл: ' + e.message, true); } finally { this.value = ''; } });
  window.scheduleImportFromAndroid = function (text) { try { importText(text); } catch (e) { toast('Не удалось открыть файл: ' + e.message, true); } };
  window.addEventListener('hashchange', function () { goTab(location.hash.slice(1)); });
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY || e.newValue === JSON.stringify(D)) return;
    toast('Данные изменены в другой вкладке. Обновите страницу, чтобы загрузить их. Экспортируйте текущий JSON, если хотите сохранить эту версию.', true);
  });
  async function getSupabase() {
    if (window.supabase) return window.supabase;
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'; s.async = true;
      var timer = setTimeout(function () { s.remove(); reject(new Error('Не удалось загрузить модуль синхронизации. Проверьте интернет.')); }, 12000);
      s.onload = function () { clearTimeout(timer); if (window.supabase) resolve(window.supabase); else reject(new Error('Модуль синхронизации недоступен.')); };
      s.onerror = function () { clearTimeout(timer); s.remove(); reject(new Error('Нет соединения с модулем синхронизации. Основное приложение работает без интернета.')); };
      document.head.appendChild(s);
    });
  }
  function validateConnection(url, key) {
    var u = new URL(url);
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost','127.0.0.1'].includes(u.hostname))) throw new Error('Адрес Supabase должен использовать HTTPS.');
    if (u.username || u.password || u.search || u.hash || u.pathname.replace(/\/$/, '')) throw new Error('Укажите только адрес проекта без пути, логина или параметров.');
    if (!key || /^sb_secret_/i.test(key)) throw new Error('Нужен публичный anon/publishable key.');
    if (key.split('.').length === 3) { try { var p = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); if (p.role === 'service_role') throw new Error('service_role ключ нельзя использовать в приложении. Вставьте anon key.'); } catch (e) { if (e.message.includes('service_role')) throw e; } }
    return u.origin;
  }
  async function cloudTask(fn) {
    if (syncBusy) return; syncBusy = true;
    document.querySelectorAll('#screen-sync button').forEach(function (b) { b.disabled = true; });
    try { await fn(); } catch (e) { $('syncStatus').textContent = 'Ошибка: ' + e.message; toast(e.message, true); }
    finally { syncBusy = false; document.querySelectorAll('#screen-sync button').forEach(function (b) { b.disabled = false; }); }
  }
  $('syncConnectForm').addEventListener('submit', function (e) { e.preventDefault(); cloudTask(async function () {
    var publicKey = $('sbKey').value.trim(), url = validateConnection($('sbUrl').value.trim(), publicKey);
    $('syncStatus').textContent = 'Подключение…'; var sdk = await getSupabase();
    if (sb) await sb.auth.stopAutoRefresh(); sb = sdk.createClient(url, publicKey);
    try { localStorage.setItem('sb_url', url); localStorage.setItem('sb_key', publicKey); } catch (error) { /* Connecting remains usable for the current tab. */ }
    var session = await sb.auth.getSession();
    if (session.error) throw session.error;
    $('syncStatus').textContent = session.data.session ? 'Аккаунт: ' + session.data.session.user.email : 'Подключено. Войдите в аккаунт.';
  }); });
  $('syncAuthForm').addEventListener('submit', function (e) { e.preventDefault(); authenticate(false); });
  async function authenticate(signup) {
    if (!$('syncAuthForm').reportValidity()) return;
    await cloudTask(async function () {
      if (!sb) throw new Error('Сначала подключите проект Supabase.');
      var credentials = {email:$('email').value.trim(), password:$('password').value};
      var r = signup ? await sb.auth.signUp(credentials) : await sb.auth.signInWithPassword(credentials);
      if (r.error) throw r.error; $('password').value = '';
      $('syncStatus').textContent = signup && !r.data.session ? 'Аккаунт создан. Подтвердите электронную почту и войдите.' : 'Вход выполнен: ' + r.data.user.email;
    });
  }
  async function cloudTransfer(push) {
    await cloudTask(async function () {
      if (!sb) throw new Error('Подключите Supabase и войдите в аккаунт.');
      var auth = await sb.auth.getUser(); if (auth.error || !auth.data.user) throw new Error('Сначала войдите в аккаунт.'); var uid = auth.data.user.id;
      var r = await sb.from('school_schedules').select('payload,updated_at').eq('user_id', uid).maybeSingle(); if (r.error) throw r.error;
      if (!push) {
        if (!r.data) throw new Error('В облаке пока нет расписания. Отправьте данные с первого устройства.');
        var remote = C.normalize(r.data.payload);
        confirmAction('Загрузить из облака?', 'В облаке: классов — ' + remote.classes.length + ', учителей — ' + remote.teachers.length + '. Эта копия заменит данные устройства.', function () { commit(remote, {message:'Облачная копия загружена.'}); $('syncStatus').textContent = 'Загружено из облака.'; });
      } else {
        var snapshot = C.clone(D), cloudVersion = r.data && r.data.updated_at;
        function send() { cloudTask(async function () {
          var write = cloudVersion ? await sb.from('school_schedules').update({payload:snapshot}).eq('user_id', uid).eq('updated_at', cloudVersion).select('updated_at') : await sb.from('school_schedules').insert({user_id:uid,payload:snapshot}).select('updated_at');
          if (write.error) throw write.error; if (!write.data || write.data.length !== 1) throw new Error('Облачная копия изменилась на другом устройстве. Проверьте её перед повторной отправкой.');
          $('syncStatus').textContent = 'Данные отправлены. На другом устройстве нажмите «Загрузить из облака».'; toast('Расписание сохранено в облаке.');
        }); }
        confirmAction('Отправить данные в облако?', cloudVersion ? 'Облачная копия будет заменена данными этого устройства. Отправляется состояние на момент открытия этого окна.' : 'В облаке будет создана копия текущих классов, учителей и расписания.', send, 'Отправить');
      }
    });
  }
  renderIcons(); load(); goTab(location.hash.slice(1));
  if ('serviceWorker' in navigator && ['http:', 'https:'].includes(location.protocol)) window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* A normal browser session does not require installation. */ }); });
})();
