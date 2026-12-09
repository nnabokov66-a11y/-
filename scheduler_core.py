"""Validated school scheduling logic. Standard library only; no GUI imports."""
from __future__ import annotations

import copy
import random
import time
import unicodedata
from collections import Counter

DN = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье']
DS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
WINDOW = 'ОКНО'


def key(value):
    return unicodedata.normalize('NFKC', str(value).strip()).lower()


def require(condition, text):
    if not condition:
        raise ValueError(text)


def label(value, field):
    require(isinstance(value, str) and 0 < len(value.strip()) <= 120, f'{field}: введите название до 120 символов.')
    return value.strip()


def integer(value, lo, hi, field):
    require(not isinstance(value, bool) and isinstance(value, (int, float, str)), f'{field}: введите целое число.')
    try:
        n = float(value)
        require(n.is_integer() and lo <= n <= hi, f'{field}: нужно целое число от {lo} до {hi}.')
    except (ValueError, OverflowError):
        raise ValueError(f'{field}: нужно целое число от {lo} до {hi}.') from None
    return int(n)


def day_list(value, allow_empty=False):
    require(isinstance(value, list), 'Дни должны быть списком.')
    out = sorted({integer(x, 0, 6, 'День недели') for x in value})
    require(allow_empty or out, 'Выберите хотя бы один учебный день.')
    return out


def fresh():
    return dict(schema_version=3, revision=0, updated_at=None, days=[0, 1, 2, 3, 4], max_per_day=7, raw=None, subs=[], classes=[], teachers=[])


def normalize_data(value):
    require(isinstance(value, dict), 'Файл должен содержать объект расписания.')
    require(isinstance(value.get('classes'), list) and isinstance(value.get('teachers'), list), 'В файле нужны списки classes и teachers.')
    require(len(value['classes']) <= 150 and len(value['teachers']) <= 500, 'Слишком много классов или учителей.')
    d = fresh()
    d['days'] = day_list(value.get('days', d['days']))
    d['max_per_day'] = integer(value.get('max_per_day', value.get('maxLessons', 7)), 1, 10, 'Лимит уроков')
    d['revision'] = value.get('revision', 0) if isinstance(value.get('revision', 0), int) and value.get('revision', 0) >= 0 else 0
    d['updated_at'] = value.get('updated_at') if isinstance(value.get('updated_at'), str) else None
    names = set()
    for c in value['classes']:
        require(isinstance(c, dict), 'Некорректная запись класса.')
        n = label(c.get('name'), 'Класс')
        require(key(n) not in names, f'Повторяется класс «{n}».')
        names.add(key(n))
        require(isinstance(c.get('lessons', []), list), 'Предметы должны быть списком.')
        lessons = {}
        for row in c.get('lessons', []):
            require(isinstance(row, (list, tuple)) and len(row) == 2, 'Некорректная запись предмета.')
            subject = label(row[0], 'Предмет')
            require(key(subject) != key(WINDOW), '«ОКНО» — служебное обозначение.')
            count = integer(row[1], 1, 70, 'Количество уроков')
            if key(subject) in lessons:
                lessons[key(subject)][1] += count
                require(lessons[key(subject)][1] <= 70, 'Слишком много уроков одного предмета.')
            else:
                lessons[key(subject)] = [subject, count]
        d['classes'].append(dict(name=n, days=day_list(c.get('days', d['days'])), lessons=list(lessons.values())))
    class_names = {key(c['name']): c['name'] for c in d['classes']}
    names = set()
    for t in value['teachers']:
        require(isinstance(t, dict) and isinstance(t.get('subjects'), list) and isinstance(t.get('classes'), list), 'Некорректная запись учителя.')
        n = label(t.get('name'), 'Учитель')
        require(key(n) not in names, f'Повторяется учитель «{n}».')
        names.add(key(n))
        subjects = {key(s): label(s, 'Предмет') for s in t['subjects']}
        classes = []
        for v in t['classes']:
            require(key(v) in class_names, f'{n}: не найден класс «{v}».')
            classes.append(class_names[key(v)])
        d['teachers'].append(dict(name=n, subjects=list(subjects.values()), classes=list(dict.fromkeys(classes)), max_hours=integer(t.get('max_hours', 4), 1, 10, 'Нагрузка учителя'), pref_days=day_list(t.get('pref_days', d['days']), True)))
    teacher_names = {key(t['name']): t['name'] for t in d['teachers']}
    require(isinstance(value.get('subs', []), list), 'Отмены должны быть списком.')
    for s in value.get('subs', []):
        require(isinstance(s, dict) and key(s.get('teacher', '')) in teacher_names, 'В отменах указан несуществующий учитель.')
        require(s.get('mode') in ('remove', 'window'), 'Неизвестный режим отмены.')
        ns = dict(teacher=teacher_names[key(s['teacher'])], day=integer(s.get('day'), 0, 6, 'День отмены'), lesson=integer(s.get('lesson'), 0, 10, 'Номер урока'), mode=s['mode'])
        if ns not in d['subs']:
            d['subs'].append(ns)
    if value.get('raw') is not None:
        raw = value['raw']
        require(isinstance(raw, list) and len(raw) == len(d['classes']), 'Сохранённое расписание не соответствует классам.')
        by_name = {}
        for r in raw:
            require(isinstance(r, dict) and key(r.get('name', '')) in class_names and key(r['name']) not in by_name, 'Некорректный класс в расписании.')
            c = next(c for c in d['classes'] if key(c['name']) == key(r['name']))
            wd = day_list(r.get('wd'))
            require(wd == r['wd'] == c['days'], 'Учебные дни расписания не совпадают с днями класса.')
            require(isinstance(r.get('days'), list) and len(r['days']) == len(wd), 'Неверное количество дней в расписании.')
            out_days = []
            for ls in r['days']:
                require(isinstance(ls, list) and len(ls) <= 10, 'В дне допускается до 10 позиций.')
                out_days.append([None if s is None or s == '' else label(s, 'Урок') for s in ls])
            by_name[key(c['name'])] = dict(name=c['name'], wd=wd, days=out_days, penalty=0)
        d['raw'] = [by_name[key(c['name'])] for c in d['classes']]
    return d


def tmatch(teacher, subject):
    return bool(subject) and subject != WINDOW and any(key(s) == key(subject) for s in teacher['subjects'])


def teacher_for(d, class_name, subject):
    return [t for t in d['teachers'] if class_name in t['classes'] and tmatch(t, subject)]


def day_union(d):
    return sorted({day for c in d['classes'] for day in c['days']}) or d['days'][:]


def validate_schedule(d, raw, count_lessons=False):
    out, occupied, loads = [], {}, Counter()
    for r in raw or []:
        counts = Counter()
        for day, ls in zip(r['wd'], r['days']):
            if len(ls) > d['max_per_day']:
                out.append(f"{r['name']}: превышен дневной лимит уроков.")
            for slot, subject in enumerate(ls):
                if not subject or subject == WINDOW:
                    continue
                counts[key(subject)] += 1
                teachers = teacher_for(d, r['name'], subject)
                if len(teachers) > 1:
                    out.append(f"{r['name']}, {subject}: назначено несколько учителей.")
                for t in teachers:
                    ident = (t['name'], day, slot)
                    if ident in occupied:
                        out.append(f"{t['name']}: {DS[day]}, урок {slot+1} одновременно в {occupied[ident]} и {r['name']}.")
                    occupied[ident] = r['name']
                    loads[t['name'], day] += 1
        if count_lessons:
            c = next((c for c in d['classes'] if c['name'] == r['name']), None)
            if c and counts != Counter({key(s): n for s, n in c['lessons']}):
                out.append(f"{r['name']}: количество предметов не соответствует учебному плану.")
    for t in d['teachers']:
        for day in day_union(d):
            if loads[t['name'], day] > t['max_hours']:
                out.append(f"{t['name']}: {DS[day]} — превышен лимит {t['max_hours']} уроков.")
    return out


def warnings(d, raw):
    out = validate_schedule(d, raw)
    for c in d['classes']:
        for subject, _ in c['lessons']:
            if not teacher_for(d, c['name'], subject):
                out.append(f"{c['name']}: для «{subject}» не назначен учитель.")
    for t in d['teachers']:
        missed = {day for r in raw or [] for day, ls in zip(r['wd'], r['days']) if day not in t['pref_days'] and r['name'] in t['classes'] and any(tmatch(t, s) for s in ls)}
        if missed:
            out.append(t['name'] + ': занятия в непредпочтительные дни — ' + ', '.join(DS[day] for day in sorted(missed)))
    return out


def trim(ls):
    while ls and ls[-1] is None:
        ls.pop()
    return ls


def apply_subs(d, raw):
    out = copy.deepcopy(raw)
    for r in out:
        for di, ls in enumerate(r['days']):
            for slot, subject in enumerate(ls[:]):
                if not subject or subject == WINDOW:
                    continue
                rules = [s for s in d['subs'] if s['day'] == r['wd'][di] and s['lesson'] in (0, slot+1) and any(t['name'] == s['teacher'] for t in teacher_for(d, r['name'], subject))]
                if any(s['mode'] == 'remove' for s in rules):
                    ls[slot] = None
                elif rules:
                    ls[slot] = WINDOW
            trim(ls)
    return out


def move_lesson(d, input_raw, class_name, from_day, from_slot, to_day, to_slot):
    raw = copy.deepcopy(input_raw)
    r = next((r for r in raw if r['name'] == class_name), None)
    require(r is not None, 'Класс не найден.')
    require(from_day in r['wd'] and to_day in r['wd'], 'Выберите учебный день класса.')
    integer(from_slot, 0, d['max_per_day']-1, 'Номер урока')
    integer(to_slot, 0, d['max_per_day']-1, 'Номер урока')
    a, b = r['days'][r['wd'].index(from_day)], r['days'][r['wd'].index(to_day)]
    require(from_slot < len(a) and a[from_slot] and a[from_slot] != WINDOW, 'В исходной ячейке нет урока.')
    subject = a[from_slot]
    b.extend([None] * max(0, to_slot+1-len(b)))
    a[from_slot], b[to_slot] = b[to_slot], subject
    trim(a)
    trim(b)
    errors = validate_schedule(d, raw, True)
    require(not errors, 'Перенос невозможен: ' + ' '.join(errors[:3]))
    return raw


def generate_schedule(input_data, timeout=6.5, seed=None):
    d = normalize_data(input_data)
    require(d['classes'], 'Добавьте хотя бы один класс.')
    rng = random.Random(seed)
    types, total, limit = [], 0, d['max_per_day']
    for ci, c in enumerate(d['classes']):
        require(c['lessons'], f"У класса {c['name']} нет предметов.")
        n = sum(n for _, n in c['lessons'])
        require(n <= len(c['days'])*limit, f"Класс {c['name']}: {n} уроков не помещаются в учебную неделю.")
        for subject, n in c['lessons']:
            ts = teacher_for(d, c['name'], subject)
            require(len(ts) <= 1, f"{c['name']}, {subject}: выберите одного учителя.")
            types.append((ci, subject, n, d['teachers'].index(ts[0]) if ts else -1))
            total += n
    require(total <= 4000, 'За один запуск поддерживается до 4000 уроков.')
    for ti, t in enumerate(d['teachers']):
        related = [x for x in types if x[3] == ti]
        available_days = {day for ci, _, _, _ in related for day in d['classes'][ci]['days']}
        n = sum(x[2] for x in related)
        cap = len(available_days)*min(limit, t['max_hours'])
        require(n <= cap, f"{t['name']}: нужно {n} уроков в неделю, доступно не больше {cap}. Увеличьте лимит нагрузки или измените назначения.")
    deadline = time.monotonic() + timeout
    for attempt in range(180):
        if time.monotonic() >= deadline:
            break
        grid = [[[None]*limit for _ in range(7)] for _ in d['classes']]
        busy = [[[False]*limit for _ in range(7)] for _ in d['teachers']]
        loads = [[0]*7 for _ in d['teachers']]
        class_loads = [[0]*7 for _ in d['classes']]
        remaining = [x[2] for x in types]
        left, failed = total, False
        while left and not failed and time.monotonic() < deadline:
            chosen, placements, priority = -1, [], float('inf')
            for i, (ci, subject, _, ti) in enumerate(types):
                if not remaining[i]:
                    continue
                available = [(day, slot) for day in d['classes'][ci]['days'] if ti < 0 or loads[ti][day] < d['teachers'][ti]['max_hours'] for slot in range(limit) if grid[ci][day][slot] is None and (ti < 0 or not busy[ti][day][slot])]
                if len(available) < remaining[i]:
                    failed = True
                    break
                p = (len(available)-remaining[i])*3+(40 if ti < 0 else 0)-remaining[i]+rng.random()*(0.6 if attempt == 0 else 8)
                if p < priority:
                    chosen, placements, priority = i, available, p
            if failed or chosen < 0:
                break
            ci, subject, _, ti = types[chosen]
            def score(p):
                day, slot = p
                ls = grid[ci][day]
                last = max((i for i, s in enumerate(ls) if s), default=-1)
                pref = 4 if ti >= 0 and day not in d['teachers'][ti]['pref_days'] else 0
                adjacent = (slot > 0 and ls[slot-1] == subject) or (slot+1 < limit and ls[slot+1] == subject)
                return class_loads[ci][day]*2.8+ls.count(subject)*7+slot*.65+max(0, slot-last-1)*1.3+pref+(loads[ti][day]*.35 if ti >= 0 else 0)+(3 if adjacent else 0)+rng.random()*(.7 if attempt == 0 else 3.8)
            day, slot = min(placements, key=score)
            grid[ci][day][slot] = subject
            class_loads[ci][day] += 1
            if ti >= 0:
                busy[ti][day][slot] = True
                loads[ti][day] += 1
            remaining[chosen] -= 1
            left -= 1
        if left == 0:
            raw = [dict(name=c['name'], wd=c['days'][:], days=[trim(grid[i][day][:]) for day in c['days']], penalty=0) for i, c in enumerate(d['classes'])]
            errors = validate_schedule(d, raw, True)
            require(not errors, '\n'.join(errors))
            return raw
    raise ValueError('За отведённое время не удалось найти расписание без конфликтов. Попробуйте ещё раз, увеличьте число учебных дней или лимит нагрузки. Предыдущее расписание сохранено.')


def parse_lessons(text):
    rows = []
    for line in text.splitlines():
        line = line.strip()
        if not line:
            continue
        subject, count = line.rsplit(':', 1) if ':' in line else (line, 1)
        rows.append([subject.strip(), integer(count, 1, 70, 'Количество уроков')])
    return normalize_data(dict(classes=[dict(name='Класс', days=[0, 1, 2, 3, 4], lessons=rows)], teachers=[], subs=[]))['classes'][0]['lessons']
