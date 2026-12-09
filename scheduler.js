/* Scheduling and data validation shared by browser, worker and Node tests. */
(function (root) {
  'use strict';
  var DAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
  var SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  var WINDOW = 'ОКНО';
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function key(v) { return String(v).trim().normalize('NFKC').toLowerCase(); }
  function assert(ok, text) { if (!ok) throw new Error(text); }
  function name(v, label) {
    assert(typeof v === 'string' && v.trim().length > 0 && v.trim().length <= 120, label + ': введите название до 120 символов.');
    return v.trim();
  }
  function integer(v, lo, hi, label) {
    assert((typeof v === 'number' || typeof v === 'string') && String(v).trim() !== '', label + ': введите число.');
    var n = Number(v);
    assert(Number.isInteger(n) && n >= lo && n <= hi, label + ': нужно целое число от ' + lo + ' до ' + hi + '.');
    return n;
  }
  function days(v, empty, label) {
    assert(Array.isArray(v), label + ': ожидается список дней.');
    var out = Array.from(new Set(v.map(function (d) { return integer(d, 0, 6, label); }))).sort(function (a, b) { return a - b; });
    assert(empty || out.length > 0, label + ': выберите хотя бы один день.');
    return out;
  }
  function fresh() { return {schema_version: 3, revision: 0, updated_at: null, days: [0, 1, 2, 3, 4], max_per_day: 7, classes: [], teachers: [], subs: [], raw: null}; }
  function normalize(input) {
    assert(input && typeof input === 'object' && !Array.isArray(input), 'Файл должен содержать объект с данными расписания.');
    assert(Array.isArray(input.classes) && Array.isArray(input.teachers), 'В файле нужны списки classes и teachers.');
    assert(input.classes.length <= 150 && input.teachers.length <= 500, 'Слишком большой файл: максимум 150 классов и 500 учителей.');
    var d = fresh();
    d.days = days(input.days === undefined ? d.days : input.days, false, 'Учебные дни');
    d.max_per_day = integer(input.max_per_day === undefined ? (input.maxLessons === undefined ? 7 : input.maxLessons) : input.max_per_day, 1, 10, 'Лимит уроков');
    d.revision = Number.isSafeInteger(input.revision) && input.revision >= 0 ? input.revision : 0;
    d.updated_at = typeof input.updated_at === 'string' && !isNaN(Date.parse(input.updated_at)) ? input.updated_at : null;
    var cn = new Set(), tn = new Set();
    d.classes = input.classes.map(function (c) {
      assert(c && typeof c === 'object', 'Некорректная запись класса.');
      var n = name(c.name, 'Класс');
      assert(!cn.has(key(n)), 'Повторяется класс «' + n + '».'); cn.add(key(n));
      assert(Array.isArray(c.lessons || []), n + ': предметы должны быть списком.');
      var ls = new Map();
      (c.lessons || []).forEach(function (row) {
        assert(Array.isArray(row) && row.length === 2, n + ': неверный формат предмета.');
        var s = name(row[0], 'Предмет'), count = integer(row[1], 1, 70, 'Количество уроков');
        assert(key(s) !== key(WINDOW), '«ОКНО» — служебное обозначение, выберите другое название предмета.');
        var previous = ls.get(key(s));
        if (previous) { previous[1] += count; assert(previous[1] <= 70, 'Слишком много уроков одного предмета.'); }
        else ls.set(key(s), [s, count]);
      });
      return {name: n, days: days(c.days === undefined ? d.days : c.days, false, 'Дни класса ' + n), lessons: Array.from(ls.values())};
    });
    var classNames = new Map(d.classes.map(function (c) { return [key(c.name), c.name]; }));
    d.teachers = input.teachers.map(function (t) {
      assert(t && Array.isArray(t.subjects) && Array.isArray(t.classes), 'Некорректная запись учителя.');
      var n = name(t.name, 'Учитель');
      assert(!tn.has(key(n)), 'Повторяется учитель «' + n + '».'); tn.add(key(n));
      var ss = new Map(); t.subjects.forEach(function (s) { var v = name(s, 'Предмет'); ss.set(key(v), v); });
      var cs = t.classes.map(function (v) { assert(classNames.has(key(v)), n + ': не найден класс «' + v + '».'); return classNames.get(key(v)); });
      return {name: n, subjects: Array.from(ss.values()), classes: Array.from(new Set(cs)), max_hours: integer(t.max_hours === undefined ? 4 : t.max_hours, 1, 10, 'Нагрузка учителя'), pref_days: days(t.pref_days === undefined ? d.days : t.pref_days, true, 'Дни учителя')};
    });
    assert(input.subs === undefined || Array.isArray(input.subs), 'subs должен быть списком.');
    d.subs = (input.subs || []).map(function (s) {
      assert(s && tn.has(key(s.teacher)), 'В отменах указан несуществующий учитель.');
      assert(s.mode === 'remove' || s.mode === 'window', 'Неизвестный режим отмены урока.');
      return {teacher: d.teachers.find(function (t) { return key(t.name) === key(s.teacher); }).name, day: integer(s.day, 0, 6, 'День отмены'), lesson: integer(s.lesson, 0, 10, 'Номер урока'), mode: s.mode};
    }).filter(function (s, i, arr) { return arr.findIndex(function (x) { return JSON.stringify(x) === JSON.stringify(s); }) === i; });
    if (input.raw !== undefined && input.raw !== null) {
      assert(Array.isArray(input.raw) && input.raw.length === d.classes.length, 'Сохранённое расписание не соответствует списку классов.');
      var seen = new Set();
      d.raw = input.raw.map(function (r) {
        assert(r && classNames.has(key(r.name)) && !seen.has(key(r.name)), 'Некорректные классы в сохранённом расписании.'); seen.add(key(r.name));
        var wd = days(r.wd, false, 'Дни расписания');
        assert(JSON.stringify(wd) === JSON.stringify(r.wd), 'Дни сохранённого расписания должны идти по порядку.');
        var c = d.classes.find(function (x) { return key(x.name) === key(r.name); });
        assert(JSON.stringify(wd) === JSON.stringify(c.days), 'Дни сохранённого расписания не совпадают с днями класса ' + c.name + '.');
        assert(Array.isArray(r.days) && r.days.length === wd.length, 'Неверное количество дней в расписании.');
        return {name: c.name, wd: wd, days: r.days.map(function (ls) {
          assert(Array.isArray(ls) && ls.length <= 10, 'В дне расписания допускается не больше 10 позиций.');
          return ls.map(function (s) { return s === null || s === '' ? null : name(s, 'Урок'); });
        }), penalty: 0};
      });
      d.raw.sort(function (a, b) { return d.classes.findIndex(function (c) { return c.name === a.name; }) - d.classes.findIndex(function (c) { return c.name === b.name; }); });
    }
    if (d.raw && !d.raw.length) d.raw = null;
    return d;
  }
  function teacherFor(d, cname, subject) {
    if (!subject || subject === WINDOW) return [];
    return d.teachers.filter(function (t) { return t.classes.includes(cname) && t.subjects.some(function (s) { return key(s) === key(subject); }); });
  }
  function dayUnion(d) { return Array.from(new Set(d.classes.flatMap(function (c) { return c.days; }))).sort(function (a, b) { return a - b; }); }
  function issues(d, raw, countLessons) {
    var out = [], occupied = new Map(), loads = new Map();
    if (!raw) return out;
    raw.forEach(function (r) {
      var counts = new Map();
      r.days.forEach(function (ls, di) {
        if (ls.length > d.max_per_day) out.push({code: 'class_limit', text: r.name + ', ' + SHORT[r.wd[di]] + ': превышен лимит уроков.'});
        ls.forEach(function (s, k) {
          if (!s || s === WINDOW) return;
          counts.set(key(s), (counts.get(key(s)) || 0) + 1);
          var teachers = teacherFor(d, r.name, s);
          if (teachers.length > 1) out.push({code: 'ambiguous', text: r.name + ', ' + s + ': назначено несколько учителей. Оставьте одного.'});
          teachers.forEach(function (t) {
            var slot = t.name + '\u0000' + r.wd[di] + '\u0000' + k;
            var loadKey = t.name + '\u0000' + r.wd[di];
            if (occupied.has(slot)) out.push({code: 'overlap', text: t.name + ': ' + SHORT[r.wd[di]] + ', урок ' + (k + 1) + ' одновременно в ' + occupied.get(slot) + ' и ' + r.name + '.'});
            occupied.set(slot, r.name); loads.set(loadKey, (loads.get(loadKey) || 0) + 1);
          });
        });
      });
      if (countLessons) {
        var c = d.classes.find(function (x) { return x.name === r.name; });
        if (c) {
          c.lessons.forEach(function (row) { if ((counts.get(key(row[0])) || 0) !== row[1]) out.push({code: 'count', text: c.name + ': не совпадает число уроков «' + row[0] + '».'}); counts.delete(key(row[0])); });
          counts.forEach(function (_, s) { out.push({code: 'unknown_subject', text: r.name + ': лишний предмет «' + s + '».'}); });
        }
      }
    });
    d.teachers.forEach(function (t) { dayUnion(d).forEach(function (day) {
      var n = loads.get(t.name + '\u0000' + day) || 0;
      if (n > t.max_hours) out.push({code: 'teacher_limit', text: t.name + ': ' + SHORT[day] + ' — ' + n + ' уроков при лимите ' + t.max_hours + '.'});
    }); });
    return out;
  }
  function notices(d, raw) {
    var out = [];
    d.classes.forEach(function (c) { c.lessons.forEach(function (r) { if (!teacherFor(d, c.name, r[0]).length) out.push(c.name + ': для «' + r[0] + '» не назначен учитель.'); }); });
    if (raw) d.teachers.forEach(function (t) {
      var missed = new Set();
      raw.forEach(function (r) { r.days.forEach(function (ls, i) { if (!t.pref_days.includes(r.wd[i]) && ls.some(function (s) { return teacherFor(d, r.name, s).includes(t); })) missed.add(SHORT[r.wd[i]]); }); });
      if (missed.size) out.push(t.name + ': занятия в непредпочтительные дни — ' + Array.from(missed).join(', ') + '.');
    });
    return out;
  }
  function trim(ls) { while (ls.length && ls[ls.length - 1] === null) ls.pop(); return ls; }
  function applySubs(d, raw) {
    if (!raw) return null;
    return raw.map(function (r) {
      return {name: r.name, wd: r.wd.slice(), days: r.days.map(function (ls, di) {
        return trim(ls.map(function (subject, k) {
          if (!subject || subject === WINDOW) return subject;
          var rules = d.subs.filter(function (s) { return s.day === r.wd[di] && (s.lesson === 0 || s.lesson === k + 1) && teacherFor(d, r.name, subject).some(function (t) { return t.name === s.teacher; }); });
          if (rules.some(function (s) { return s.mode === 'remove'; })) return null;
          return rules.length ? WINDOW : subject;
        }));
      }), penalty: 0};
    });
  }
  function teacherGrid(d, raw, teacherName) {
    var wd = dayUnion(d), t = d.teachers.find(function (x) { return x.name === teacherName; });
    var grid = wd.map(function () { return Array.from({length: d.max_per_day}, function () { return []; }); });
    if (t) (raw || []).forEach(function (r) { r.days.forEach(function (ls, di) { ls.forEach(function (s, k) {
      if (teacherFor(d, r.name, s).includes(t)) { while (grid[wd.indexOf(r.wd[di])].length <= k) grid[wd.indexOf(r.wd[di])].push([]); grid[wd.indexOf(r.wd[di])][k].push({subject: s, className: r.name}); }
    }); }); });
    return {wd: wd, days: grid};
  }
  function generate(input, opts) {
    var d = normalize(input), options = opts || {}, started = Date.now(), deadline = started + (options.timeoutMs || 3500), random = options.random || Math.random;
    assert(d.classes.length, 'Добавьте хотя бы один класс.');
    var max = d.max_per_day, types = [], total = 0;
    d.classes.forEach(function (c, ci) {
      assert(c.lessons.length, 'У класса ' + c.name + ' нет предметов.');
      var n = c.lessons.reduce(function (s, row) { return s + row[1]; }, 0);
      assert(n <= c.days.length * max, c.name + ': ' + n + ' уроков не помещаются в ' + c.days.length + ' дней при лимите ' + max + '.');
      c.lessons.forEach(function (row) {
        var ts = teacherFor(d, c.name, row[0]);
        assert(ts.length <= 1, c.name + ', ' + row[0] + ': выберите одного учителя для этого предмета и класса.');
        types.push({ci: ci, subject: row[0], count: row[1], ti: ts.length ? d.teachers.indexOf(ts[0]) : -1}); total += row[1];
      });
    });
    assert(total <= 4000, 'За один запуск поддерживается до 4000 уроков. Разделите очень большую школу на несколько файлов.');
    d.teachers.forEach(function (t, ti) {
      var relevant = types.filter(function (x) { return x.ti === ti; });
      var td = new Set(relevant.flatMap(function (x) { return d.classes[x.ci].days; }));
      var need = relevant.reduce(function (s, x) { return s + x.count; }, 0);
      assert(need <= td.size * Math.min(max, t.max_hours), t.name + ': нужно ' + need + ' уроков в неделю, доступно не больше ' + (td.size * Math.min(max, t.max_hours)) + '. Увеличьте лимит нагрузки или измените назначения.');
    });
    var attempts = 0;
    while (Date.now() < deadline && attempts < (options.maxAttempts || 180)) {
      attempts++;
      var grid = d.classes.map(function () { return Array.from({length: 7}, function () { return Array(max).fill(null); }); });
      var busy = d.teachers.map(function () { return Array.from({length: 7}, function () { return Array(max).fill(false); }); });
      var loads = d.teachers.map(function () { return Array(7).fill(0); });
      var remaining = types.map(function (x) { return x.count; }), left = total, failed = false;
      var classLoads = d.classes.map(function () { return Array(7).fill(0); });
      while (left && !failed) {
        if (Date.now() >= deadline) { failed = true; break; }
        var chosen = -1, placements = [], bestPriority = Infinity;
        for (var ix = 0; ix < types.length; ix++) {
          if (!remaining[ix]) continue;
          var type = types[ix], c = d.classes[type.ci], available = [];
          c.days.forEach(function (day) {
            if (type.ti >= 0 && loads[type.ti][day] >= d.teachers[type.ti].max_hours) return;
            for (var slot = 0; slot < max; slot++) if (grid[type.ci][day][slot] === null && (type.ti < 0 || !busy[type.ti][day][slot])) available.push([day, slot]);
          });
          if (available.length < remaining[ix]) { failed = true; break; }
          var priority = (available.length - remaining[ix]) * 3 + (type.ti < 0 ? 40 : 0) - remaining[ix] + random() * (attempts === 1 ? 0.6 : 8);
          if (priority < bestPriority) { bestPriority = priority; chosen = ix; placements = available; }
        }
        if (failed || chosen < 0) break;
        var task = types[chosen], bestSlot = null, bestScore = Infinity;
        placements.forEach(function (p) {
          var day = p[0], slot = p[1], ls = grid[task.ci][day];
          var same = ls.filter(function (s) { return s === task.subject; }).length;
          var last = -1; for (var j = 0; j < max; j++) if (ls[j]) last = j;
          var gap = Math.max(0, slot - last - 1);
          var pref = task.ti >= 0 && !d.teachers[task.ti].pref_days.includes(day) ? 4 : 0;
          var score = classLoads[task.ci][day] * 2.8 + same * 7 + slot * 0.65 + gap * 1.3 + pref + (task.ti >= 0 ? loads[task.ti][day] * 0.35 : 0) + random() * (attempts === 1 ? 0.7 : 3.8);
          if (ls[slot - 1] === task.subject || ls[slot + 1] === task.subject) score += 3;
          if (score < bestScore) { bestScore = score; bestSlot = p; }
        });
        var day = bestSlot[0], slot = bestSlot[1];
        grid[task.ci][day][slot] = task.subject; classLoads[task.ci][day]++;
        if (task.ti >= 0) { busy[task.ti][day][slot] = true; loads[task.ti][day]++; }
        remaining[chosen]--; left--;
      }
      if (!left) {
        var raw = d.classes.map(function (c, i) { return {name: c.name, wd: c.days.slice(), days: c.days.map(function (day) { return trim(grid[i][day].slice()); }), penalty: 0}; });
        var errors = issues(d, raw, true);
        assert(!errors.length, errors.map(function (e) { return e.text; }).join('\n'));
        return {raw: raw, attempts: attempts, notices: notices(d, raw), elapsed: Date.now() - started};
      }
    }
    throw new Error('За отведённое время не удалось найти расписание без конфликтов. Попробуйте ещё раз, увеличьте число учебных дней или дневной лимит учителя. Предыдущее расписание сохранено.');
  }
  function moveLesson(d, inputRaw, className, fromDay, fromSlot, toDay, toSlot) {
    var raw = clone(inputRaw), r = raw.find(function (x) { return x.name === className; });
    assert(r, 'Класс не найден.');
    integer(fromSlot, 0, d.max_per_day - 1, 'Номер урока'); integer(toSlot, 0, d.max_per_day - 1, 'Номер урока');
    var ai = r.wd.indexOf(fromDay), bi = r.wd.indexOf(toDay);
    assert(ai >= 0 && bi >= 0, 'Выберите учебный день класса.');
    var A = r.days[ai], B = r.days[bi], subject = A[fromSlot];
    assert(subject && subject !== WINDOW, 'В исходной ячейке нет урока.');
    while (B.length <= toSlot) B.push(null);
    A[fromSlot] = B[toSlot] || null; B[toSlot] = subject; trim(A); trim(B);
    var errors = issues(d, raw, true);
    assert(!errors.length, 'Перенос невозможен: ' + errors.map(function (e) { return e.text; }).slice(0, 3).join(' '));
    return raw;
  }
  function parseLessons(text) {
    var rows = text.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean).map(function (s) {
      var i = s.lastIndexOf(':'); return [i < 0 ? s : s.slice(0, i).trim(), i < 0 ? 1 : integer(s.slice(i + 1).trim(), 1, 70, 'Количество уроков')];
    });
    return normalize({classes: [{name: 'Класс', days: [0, 1, 2, 3, 4], lessons: rows}], teachers: [], subs: []}).classes[0].lessons;
  }
  function demoData() {
    var d = fresh();
    d.classes = ['9А', '9Б', '10А'].map(function (n) { return {name: n, days: d.days.slice(), lessons: [['Математика', 5], ['Русский язык', 4], ['Литература', 3], ['История', 2], ['Физика', 3], ['Биология', 2]]}; });
    d.teachers = [['Елена Волкова', ['Математика'], 5], ['Анна Смирнова', ['Русский язык', 'Литература'], 6], ['Дмитрий Орлов', ['Физика'], 4], ['Ольга Соколова', ['История', 'Биология'], 4]].map(function (x) { return {name: x[0], subjects: x[1], classes: ['9А', '9Б', '10А'], max_hours: x[2], pref_days: d.days.slice()}; });
    return d;
  }
  var api = {DAYS: DAYS, SHORT: SHORT, WINDOW: WINDOW, fresh: fresh, normalize: normalize, clone: clone, key: key, teacherFor: teacherFor, dayUnion: dayUnion, issues: issues, notices: notices, applySubs: applySubs, teacherGrid: teacherGrid, generate: generate, moveLesson: moveLesson, parseLessons: parseLessons, demoData: demoData};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ScheduleCore = api;
})(typeof self !== 'undefined' ? self : globalThis);
