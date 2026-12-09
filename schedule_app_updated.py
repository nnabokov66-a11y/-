# -*- coding: utf-8 -*-
"""Расписание школы — настольное приложение (tkinter, без сторонних библиотек).
Запуск: python schedule_app_updated.py
Данные сохраняются в папке Raspisanie профиля пользователя."""
import copy, json, os, sys, webbrowser, tempfile, shutil, threading, queue
from datetime import datetime, timezone
from scheduler_core import (normalize_data, tmatch, day_union, apply_subs, warnings,
                            parse_lessons, generate_schedule, move_lesson, validate_schedule)
from html import escape as esc
import tkinter as tk
from tkinter import ttk, messagebox, filedialog

DN = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье']
DS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
BASE = os.path.dirname(sys.executable if getattr(sys, 'frozen', False) else os.path.abspath(__file__))
DATA_DIR = os.path.join(os.environ.get('APPDATA') or os.path.expanduser('~'), 'Raspisanie')
try: os.makedirs(DATA_DIR, exist_ok=True)
except OSError: DATA_DIR = BASE
SAVE = os.path.join(DATA_DIR, 'schedule_data.json')
BG, HEAD, BLUE, ACC, FONT = '#f2f5fb', '#1f3a7a', '#2c56a8', '#f5a623', 'Segoe UI'
PAL = ['#dbe7ff', '#ffe3d6', '#dff5e1', '#fff3c4', '#f1dcff', '#d3f1f4', '#ffd9e6', '#e4ead6', '#ffe9c7', '#d9e0ff']


def demo():
    """Данные по умолчанию: пустые списки классов и учителей."""
    return {'days': [0, 1, 2, 3, 4], 'max_per_day': 7, 'raw': None, 'subs': [], 'classes': [], 'teachers': []}


# ======================= ЛОГИКА =======================
def print_html(res):
    sheets = ''
    for cr in res:
        m = max([len(d) for d in cr['days']] + [1])
        rows = ''.join(f'<tr><td><b>{k + 1}</b></td>' + ''.join(
            f"<td>{esc(d[k]) if k < len(d) and d[k] and d[k] != 'ОКНО' else '—'}</td>" for d in cr['days']) + '</tr>' for k in range(m))
        heads = ''.join(f'<th>{DN[d]}</th>' for d in cr['wd'])
        sheets += (f"<div class=s><h1>Расписание занятий</h1><h2>Класс {esc(cr['name'])}</h2>"
                   f"<table><tr><th>№</th>{heads}</tr>{rows}</table>"
                   "<p>Классный руководитель: ______________________ &nbsp; Дата: ____________</p></div>")
    return ("<!DOCTYPE html><html lang=ru><head><meta charset=utf-8><title>Расписание</title><style>"
            "@page{size:A4;margin:15mm}body{font-family:Segoe UI,Arial,sans-serif}.s{page-break-after:always}"
            ".s:last-child{page-break-after:auto}h1,h2{text-align:center;margin:0 0 8px}"
            "table{width:100%;border-collapse:collapse}th,td{border:1px solid #444;padding:8px;text-align:center;height:32px}"
            "th{background:#2c56a8;color:#fff}td:first-child{background:#eef1f8}th,td:first-child{-webkit-print-color-adjust:exact;print-color-adjust:exact}"
            "</style></head><body>" + sheets + "<script>onload=()=>print()</script></body></html>")


# ======================= ИНТЕРФЕЙС =======================
def dialog(app, title, entries=(), days=None, dlabel='Учебные дни', checks=None, text=None):
    w = tk.Toplevel(app); w.title(title); w.transient(app); w.grab_set(); w.resizable(False, False)
    vals = {}; r = 0
    for k, lab, ini in entries:
        ttk.Label(w, text=lab).grid(row=r, column=0, sticky='w', padx=8, pady=4)
        v = tk.StringVar(value=str(ini)); ttk.Entry(w, textvariable=v, width=44).grid(row=r, column=1, padx=8, sticky='w'); vals[k] = v; r += 1

    def group(label, names, sel):
        nonlocal r
        ttk.Label(w, text=label).grid(row=r, column=0, sticky='nw', padx=8, pady=4)
        f = ttk.Frame(w); f.grid(row=r, column=1, sticky='w', padx=8)
        vs = []
        for i, n in enumerate(names):
            v = tk.BooleanVar(value=n in sel); ttk.Checkbutton(f, text=n, variable=v).grid(row=i // 6, column=i % 6, sticky='w'); vs.append(v)
        r += 1
        return vs
    dv = group(dlabel, DS, [DS[i] for i in days]) if days is not None else None
    cv = group(checks[0], checks[1], checks[2]) if checks else None
    tx = None
    if text:
        ttk.Label(w, text=text[0], wraplength=170).grid(row=r, column=0, sticky='nw', padx=8, pady=4)
        tx = tk.Text(w, width=44, height=10); tx.grid(row=r, column=1, padx=8, pady=4); tx.insert('1.0', text[1]); r += 1
    out = {}

    def ok():
        out.update({k: v.get().strip() for k, v in vals.items()})
        if dv is not None: out['days'] = [i for i, v in enumerate(dv) if v.get()]
        if cv is not None: out['checks'] = [n for n, v in zip(checks[1], cv) if v.get()]
        if tx: out['text'] = tx.get('1.0', 'end')
        out['_ok'] = 1; w.destroy()
    ttk.Button(w, text='OK', command=ok).grid(row=r, column=1, sticky='e', padx=8, pady=8)
    app.wait_window(w)
    return out if out.get('_ok') else None


class App(tk.Tk):
    def __init__(self):
        super().__init__(); self.title('Расписание школы · 3.0'); self.geometry('1180x800'); self.minsize(900, 650)
        self.read_only_on_error = False; self.load_error = None; self.generating = False
        self.save_path = SAVE
        self.D = self.load(); self.raw = None; self.res = None; self.warn = []; self.sel = None
        raw = self.D.get('raw')
        if raw and [r['name'] for r in raw] == [c['name'] for c in self.D['classes']]: self.raw = raw
        self.configure(bg=BG)
        st = ttk.Style(); st.theme_use('clam')
        st.configure('.', background=BG, font=(FONT, 10)); st.configure('TLabel', background=BG); st.configure('TCheckbutton', background=BG)
        st.configure('TNotebook', background=BG, borderwidth=0, tabmargins=(10, 8, 10, 0))
        st.configure('TNotebook.Tab', padding=(16, 8), background='#dfe6f5', foreground='#35456b', font=(FONT, 10, 'bold'))
        st.map('TNotebook.Tab', background=[('selected', BLUE)], foreground=[('selected', 'white')])
        st.configure('TButton', padding=(12, 7), background='#e3e9f7', foreground='#1e2a44', borderwidth=0)
        st.map('TButton', background=[('active', '#cfd9f2')])
        st.configure('Accent.TButton', background=ACC, foreground=HEAD, font=(FONT, 10, 'bold'))
        st.map('Accent.TButton', background=[('active', '#ffc24b')])
        st.configure('Treeview', rowheight=28, font=(FONT, 10), fieldbackground='white', borderwidth=0)
        st.map('Treeview', background=[('selected', BLUE)], foreground=[('selected', 'white')])
        st.configure('Treeview.Heading', background=BLUE, foreground='white', font=(FONT, 10, 'bold'), padding=6, relief='flat')
        hd = tk.Frame(self, bg=HEAD); hd.pack(fill='x')
        tk.Label(hd, text='Расписание школы', bg=HEAD, fg='white', font=(FONT, 19, 'bold')).pack(anchor='w', padx=20, pady=(12, 0))
        tk.Label(hd, text='Учебная неделя · единая проверка занятости учителей · печать А4', bg=HEAD, fg='#b9c7ee', font=(FONT, 10)).pack(anchor='w', padx=22, pady=(0, 12))
        tk.Frame(self, bg=ACC, height=4).pack(fill='x')
        nb = ttk.Notebook(self); nb.pack(fill='both', expand=1)
        self.t1, self.t2, self.t3, self.t4, self.t5 = [ttk.Frame(nb) for _ in range(5)]
        for f, n in zip((self.t5, self.t2, self.t3, self.t4, self.t1), ('Расписание', 'Классы', 'Учителя', 'Отмены и окна', 'Настройки')): nb.add(f, text=n)
        self.nb = nb
        self.build_settings(); self.build_lists(); self.build_subs(); self.build_result()
        self.refresh(); self.recompute()
        self.protocol('WM_DELETE_WINDOW', self.on_close)
        if self.load_error:
            self.after(150, lambda: messagebox.showerror('Не удалось прочитать данные', self.load_error + '\nИсходный файл не изменён. Откройте исправный JSON или выберите другой файл сохранения.'))

    # ---- данные ----
    def load(self):
        try:
            with open(self.save_path, encoding='utf-8-sig') as f:
                return normalize_data(json.load(f))
        except FileNotFoundError:
            return demo()
        except (OSError, ValueError, TypeError, KeyError) as error:
            self.read_only_on_error = True
            self.load_error = str(error)
            return demo()

    def save(self):
        if self.read_only_on_error:
            return False
        temporary = None
        try:
            self.D['revision'] = self.D.get('revision', 0) + 1
            self.D['updated_at'] = datetime.now(timezone.utc).isoformat()
            self.D['schema_version'] = 3
            folder = os.path.dirname(os.path.abspath(self.save_path))
            with tempfile.NamedTemporaryFile('w', encoding='utf-8', dir=folder, prefix='.schedule-', suffix='.tmp', delete=False) as f:
                temporary = f.name
                json.dump(self.D, f, ensure_ascii=False, indent=2)
                f.flush()
                os.fsync(f.fileno())
            if os.path.isfile(self.save_path):
                shutil.copy2(self.save_path, self.save_path + '.bak')
            os.replace(temporary, self.save_path)
            temporary = None
            return True
        except OSError as error:
            messagebox.showerror('Данные не сохранены', str(error) + '\nСохраните копию в другую папку.')
            return False
        finally:
            if temporary and os.path.isfile(temporary):
                os.unlink(temporary)

    def on_close(self):
        if self.save() or messagebox.askyesno('Выйти без сохранения?', 'Изменения не сохранены. Закрыть программу?'):
            self.destroy()

    @staticmethod
    def sel_idx(tv):
        s = tv.selection()
        return tv.index(s[0]) if s else None

    # ---- вкладка 1 ----
    def build_settings(self):
        f = self.t1
        ttk.Label(f, text='Учебные дни по умолчанию (для новых классов; у каждого класса можно задать свои):').pack(anchor='w', padx=12, pady=(14, 4))
        fr = ttk.Frame(f); fr.pack(anchor='w', padx=12); self.dv = []
        for i, n in enumerate(DN):
            v = tk.BooleanVar(value=i in self.D['days']); ttk.Checkbutton(fr, text=n, variable=v, command=self.set_defaults).pack(side='left', padx=4); self.dv.append(v)
        ttk.Label(f, text='Максимум уроков в день у класса:').pack(anchor='w', padx=12, pady=(16, 4))
        self.mpd = tk.IntVar(value=self.D['max_per_day'])
        spin = ttk.Spinbox(f, from_=1, to=10, textvariable=self.mpd, width=5, command=self.set_defaults)
        spin.pack(anchor='w', padx=12)
        spin.bind('<FocusOut>', lambda e: self.set_defaults())
        spin.bind('<Return>', lambda e: self.set_defaults())
        ttk.Button(f, text='↺ Очистить все данные', command=self.reset).pack(anchor='w', padx=12, pady=(24, 8))
        savebar = ttk.Frame(f); savebar.pack(anchor='w', padx=12, pady=6)
        ttk.Button(savebar, text='📂 Выбрать файл сохранения…', command=self.choose_save_file, style='Accent.TButton').pack(side='left', padx=(0, 8))
        ttk.Button(savebar, text='📥 Открыть данные из файла…', command=self.open_data_file).pack(side='left', padx=4)
        ttk.Button(savebar, text='📤 Сохранить копию…', command=self.export_data).pack(side='left', padx=4)
        self.save_location = ttk.Label(f, text='', foreground='#7a869e', wraplength=900)
        self.save_location.pack(anchor='w', padx=12, pady=6)
        self.update_save_location()

    def update_save_location(self):
        if hasattr(self, 'save_location'):
            self.save_location.config(text=f'Текущий файл автосохранения: {self.save_path}')

    def choose_save_file(self):
        path = filedialog.asksaveasfilename(
            parent=self, title='Выбрать файл для автосохранения',
            defaultextension='.json',
            filetypes=[('Файлы данных JSON', '*.json'), ('Все файлы', '*.*')],
            initialfile=os.path.basename(self.save_path) or 'schedule_data.json'
        )
        if not path:
            return
        self.save_path = path
        self.read_only_on_error = False
        if not self.save():
            return
        self.update_save_location()
        messagebox.showinfo('Сохранение', f'Теперь данные автоматически сохраняются в файл:\n{path}')

    def export_data(self):
        path = filedialog.asksaveasfilename(
            parent=self, title='Сохранить копию данных',
            defaultextension='.json',
            filetypes=[('Файлы данных JSON', '*.json'), ('Все файлы', '*.*')],
            initialfile='schedule_backup.json'
        )
        if not path:
            return
        try:
            with open(path, 'w', encoding='utf-8') as f:
                json.dump(self.D, f, ensure_ascii=False, indent=2)
            messagebox.showinfo('Экспорт', f'Копия данных сохранена в файл:\n{path}')
        except OSError as e:
            messagebox.showerror('Ошибка сохранения', str(e))

    def open_data_file(self):
        path = filedialog.askopenfilename(
            parent=self, title='Открыть файл данных',
            filetypes=[('Файлы данных JSON', '*.json'), ('Все файлы', '*.*')]
        )
        if not path:
            return
        try:
            with open(path, encoding='utf-8-sig') as f:
                data = normalize_data(json.load(f))
            if not messagebox.askyesno('Открыть данные', 'Заменить текущие данные данными из выбранного файла?'):
                return
            self.D = data
            self.read_only_on_error = False
            self.save_path = path
            self.raw = data.get('raw')
            if self.raw and [r.get('name') for r in self.raw] != [c.get('name') for c in self.D['classes']]:
                self.raw = None
                self.D['raw'] = None
            for i, v in enumerate(self.dv):
                v.set(i in self.D.get('days', []))
            self.mpd.set(self.D.get('max_per_day', 7))
            self.refresh()
            self.recompute()
            self.save()
            self.update_save_location()
            messagebox.showinfo('Открытие', 'Данные загружены.')
        except (OSError, json.JSONDecodeError, ValueError, TypeError) as e:
            messagebox.showerror('Не удалось открыть файл', str(e))

    def set_defaults(self):
        selected = [i for i, v in enumerate(self.dv) if v.get()]
        try:
            n = self.mpd.get()
            if not selected or not 1 <= n <= 10:
                raise ValueError('Выберите учебные дни и лимит от 1 до 10 уроков.')
        except (ValueError, tk.TclError) as error:
            messagebox.showwarning('Настройки', str(error))
            for i, v in enumerate(self.dv):
                v.set(i in self.D['days'])
            self.mpd.set(self.D['max_per_day'])
            return
        if n != self.D['max_per_day']:
            self.raw = None
            self.D['raw'] = None
        self.D['days'] = selected
        self.D['max_per_day'] = n
        self.recompute()
        self.save()

    def reset(self):
        if not messagebox.askyesno('Сброс', 'Удалить всех учителей, классы и замены?'): return
        self.D = demo(); self.raw = None; self.read_only_on_error = False
        for i, v in enumerate(self.dv): v.set(i in self.D['days'])
        self.mpd.set(7); self.refresh(); self.recompute(); self.save()

    # ---- вкладки 2, 3 ----
    def listtab(self, frame, cols, widths, add, edit, delete):
        tv = ttk.Treeview(frame, columns=cols, show='headings', height=16)
        for c, wd in zip(cols, widths): tv.heading(c, text=c); tv.column(c, width=wd, anchor='w')
        tv.tag_configure('odd', background='#eef3ff'); tv.pack(fill='both', expand=1, padx=10, pady=10)
        bar = ttk.Frame(frame); bar.pack(pady=(0, 10))
        for t, cmd in (('+ Добавить', add), ('✎ Изменить', edit), ('✕ Удалить', delete)): ttk.Button(bar, text=t, command=cmd, style='Accent.TButton' if t.startswith('+') else 'TButton').pack(side='left', padx=4)
        tv.bind('<Double-1>', lambda e: edit())
        return tv

    def build_lists(self):
        self.tv_c = self.listtab(self.t2, ('Класс', 'Учебные дни', 'Предметы (уроков в неделю)'), (110, 240, 640),
                                 lambda: self.cls_edit(True), lambda: self.cls_edit(False), self.cls_del)
        self.tv_t = self.listtab(self.t3, ('ФИО', 'Предметы', 'Классы', 'Макс. ч/день', 'Предпочитаемые дни'), (200, 240, 160, 100, 240),
                                 lambda: self.tch_edit(True), lambda: self.tch_edit(False), self.tch_del)

    def cls_edit(self, new):
        idx = None if new else self.sel_idx(self.tv_c)
        if not new and idx is None:
            return
        c = self.D['classes'][idx] if idx is not None else {'name': '', 'days': self.D['days'][:], 'lessons': []}
        r = dialog(self, 'Класс', [('name', 'Название класса', c['name'])], days=c['days'],
                   text=('Предметы: «Название: уроков в неделю»', '\n'.join(f'{subject}: {n}' for subject, n in c['lessons'])))
        if not r:
            return
        try:
            next_data = copy.deepcopy(self.D)
            nc = dict(name=r['name'], days=r['days'], lessons=parse_lessons(r['text']))
            if idx is None:
                next_data['classes'].append(nc)
            else:
                next_data['classes'][idx] = nc
                for t in next_data['teachers']:
                    t['classes'] = [nc['name'] if n == c['name'] else n for n in t['classes']]
            next_data['raw'] = None
            self.D = normalize_data(next_data)
            self.raw = None
            self.refresh(); self.recompute(); self.save()
        except ValueError as error:
            messagebox.showwarning('Проверьте данные класса', str(error))

    def cls_del(self):
        idx = self.sel_idx(self.tv_c)
        if idx is None or not messagebox.askyesno('Удаление', 'Удалить выбранный класс?'): return
        name = self.D['classes'].pop(idx)['name']
        for t in self.D['teachers']: t['classes'] = [x for x in t['classes'] if x != name]
        self.raw = None; self.D['raw'] = None; self.refresh(); self.recompute(); self.save()

    def tch_edit(self, new):
        idx = None if new else self.sel_idx(self.tv_t)
        if not new and idx is None:
            return
        t = self.D['teachers'][idx] if idx is not None else dict(name='', subjects=[], classes=[], max_hours=4, pref_days=day_union(self.D))
        r = dialog(self, 'Учитель', [('name', 'ФИО', t['name']), ('subj', 'Предметы через запятую', ', '.join(t['subjects'])), ('mh', 'Лимит уроков в день', t['max_hours'])],
                   days=t['pref_days'], dlabel='Предпочтительные дни', checks=('Классы', [c['name'] for c in self.D['classes']], t['classes']))
        if not r:
            return
        try:
            next_data = copy.deepcopy(self.D)
            nt = dict(name=r['name'], subjects=[s.strip() for s in r['subj'].split(',') if s.strip()], classes=r['checks'], max_hours=r['mh'], pref_days=r['days'])
            if not nt['subjects']:
                raise ValueError('Укажите хотя бы один предмет.')
            if idx is None:
                next_data['teachers'].append(nt)
            else:
                next_data['teachers'][idx] = nt
                for sub in next_data['subs']:
                    if sub['teacher'] == t['name']:
                        sub['teacher'] = nt['name']
            next_data['raw'] = None
            self.D = normalize_data(next_data)
            self.raw = None
            self.refresh(); self.recompute(); self.save()
        except ValueError as error:
            messagebox.showwarning('Проверьте данные учителя', str(error))

    def tch_del(self):
        idx = self.sel_idx(self.tv_t)
        if idx is None or not messagebox.askyesno('Удаление', 'Удалить выбранного учителя?'): return
        name = self.D['teachers'].pop(idx)['name']
        self.D['subs'] = [s for s in self.D['subs'] if s['teacher'] != name]
        self.raw = None; self.D['raw'] = None
        self.refresh(); self.recompute(); self.save()

    # ---- вкладка 4: замены ----
    def build_subs(self):
        f = self.t4; row = ttk.Frame(f); row.pack(anchor='w', padx=10, pady=12)
        lessons = ['Весь день'] + [f'№ {i}' for i in range(1, 11)]
        modes = ['Отменить уроки (номера сохранятся)', 'Поставить «окно» — слот останется пустым']
        for lab, attr, kw in (('Учитель', 's_t', {'width': 24}), ('День', 's_d', {'width': 14}),
                              ('Урок', 's_l', {'width': 10, 'values': lessons}), ('Что сделать', 's_m', {'width': 38, 'values': modes})):
            c = ttk.Frame(row); c.pack(side='left', padx=4); ttk.Label(c, text=lab).pack(anchor='w')
            w = ttk.Combobox(c, state='readonly', **kw); w.pack(); setattr(self, attr, w)
        self.s_l.current(0); self.s_m.current(0)
        ttk.Button(row, text='+ Добавить замену', command=self.add_sub, style='Accent.TButton').pack(side='left', padx=8, anchor='s')
        self.lb_s = tk.Listbox(f, height=14, font=(FONT, 11), bg='white', relief='flat', highlightthickness=1, highlightbackground='#d5dcee', selectbackground=BLUE, activestyle='none'); self.lb_s.pack(fill='both', expand=1, padx=10)
        ttk.Button(f, text='✕ Удалить выбранную замену', command=self.del_sub).pack(pady=10)
        ttk.Label(f, text='Отмены сохраняют номера остальных уроков и применяются повторно после генерации.', foreground='#7a869e').pack(pady=(0, 8))

    def add_sub(self):
        if self.s_t.current() < 0 or self.s_d.current() < 0:
            messagebox.showwarning('Замены', 'Сначала добавьте учителя и классы.'); return
        sub = {'teacher': self.s_t.get(), 'day': self.day_ids[self.s_d.current()], 'lesson': self.s_l.current(), 'mode': 'remove' if self.s_m.current() == 0 else 'window'}
        if sub not in self.D['subs']:
            self.D['subs'].append(sub)
        self.refresh_subs(); self.recompute(); self.save()

    def del_sub(self):
        s = self.lb_s.curselection()
        if not s: return
        self.D['subs'].pop(s[0]); self.refresh_subs(); self.recompute(); self.save()

    def refresh_subs(self):
        self.lb_s.delete(0, 'end')
        for s in self.D['subs']:
            self.lb_s.insert('end', f"{s['teacher']} — {DN[s['day']]}, {'весь день' if s['lesson'] == 0 else 'урок № ' + str(s['lesson'])}: "
                                    f"{'удалить уроки' if s['mode'] == 'remove' else 'поставить окно'}")

    # ---- вкладка 5: расписание ----
    def build_result(self):
        f = self.t5; bar = ttk.Frame(f); bar.pack(fill='x', padx=10, pady=8)
        self.generate_button = ttk.Button(bar, text='Сгенерировать', command=self.generate, style='Accent.TButton')
        self.generate_button.pack(side='left')
        self.edit_base = tk.BooleanVar(value=False)
        editbar = ttk.Frame(f); editbar.pack(fill='x', padx=10, pady=(0, 4))
        ttk.Checkbutton(editbar, text='Редактировать основу', variable=self.edit_base, command=self.show).pack(side='left', padx=4)
        self.mode = ttk.Combobox(bar, state='readonly', width=14, values=['По классам', 'По учителям']); self.mode.current(0)
        self.item = ttk.Combobox(bar, state='readonly', width=24)
        self.mode.pack(side='left', padx=(14, 4)); self.item.pack(side='left', padx=4)
        self.mode.bind('<<ComboboxSelected>>', lambda e: (self.item.set(''), self.fill_items(), self.show()))
        self.item.bind('<<ComboboxSelected>>', lambda e: self.show())
        ttk.Button(bar, text='📄 Печать А4 по классам', command=self.print_a4, style='Accent.TButton').pack(side='left', padx=10)
        self.status = ttk.Label(bar, text='', foreground='#2c56a8'); self.status.pack(side='left', padx=6)
        gridwrap = ttk.Frame(f); gridwrap.pack(fill='both', expand=1, padx=10, pady=6)
        canvas = tk.Canvas(gridwrap, bg=BG, highlightthickness=0)
        scrollbar = ttk.Scrollbar(gridwrap, orient='vertical', command=canvas.yview)
        scrollbar.pack(side='right', fill='y'); canvas.pack(side='left', fill='both', expand=1)
        canvas.configure(yscrollcommand=scrollbar.set)
        self.gf = tk.Frame(canvas, bg=BG)
        grid_window = canvas.create_window((0, 0), window=self.gf, anchor='nw')
        self.gf.bind('<Configure>', lambda e: canvas.configure(scrollregion=canvas.bbox('all')))
        canvas.bind('<Configure>', lambda e: canvas.itemconfigure(grid_window, width=e.width))
        self.cells = {}
        self.info = ttk.Label(f, wraplength=1050, foreground='#b36b00'); self.info.pack(anchor='w', padx=10, pady=4)
        ttk.Label(f, foreground='#7a869e', wraplength=1050, text='Для ручной правки включите «Редактировать основу», выберите урок и позицию назначения. '
                  'Перенос проверяется на конфликты; номера других уроков и правила отмен сохраняются.').pack(anchor='w', padx=10, pady=(0, 8))

    def refresh(self):
        D = self.D
        self.tv_c.delete(*self.tv_c.get_children()); self.tv_t.delete(*self.tv_t.get_children())
        for i, c in enumerate(D['classes']):
            self.tv_c.insert('', 'end', tags=('odd',) if i % 2 else (), values=(c['name'], ', '.join(DS[d] for d in c['days']), ', '.join(f'{s} — {n}' for s, n in c['lessons'])))
        for i, t in enumerate(D['teachers']):
            self.tv_t.insert('', 'end', tags=('odd',) if i % 2 else (), values=(t['name'], ', '.join(t['subjects']), ', '.join(t['classes']), t['max_hours'], ', '.join(DS[d] for d in t['pref_days'])))
        self.s_t['values'] = [t['name'] for t in D['teachers']]
        if self.s_t.current() < 0 and D['teachers']: self.s_t.current(0)
        self.day_ids = day_union(D); self.s_d['values'] = [DN[d] for d in self.day_ids]
        if self.s_d.current() < 0: self.s_d.current(0)
        self.refresh_subs()

    def recompute(self):
        if self.raw is None: self.res = None; self.warn = []
        else: self.res = apply_subs(self.D, self.raw); self.warn = warnings(self.D, self.res)
        self.fill_items(); self.show()

    def fill_items(self):
        names = ([r['name'] for r in self.res] if self.res else []) if self.mode.current() == 0 else [t['name'] for t in self.D['teachers']]
        self.item['values'] = names
        if names and self.item.current() < 0: self.item.current(0)

    def show(self):
        for w in self.gf.winfo_children(): w.destroy()
        self.sel = None; self.cells = {}; cls_mode = self.mode.current() == 0
        if not self.res:
            self.info.config(text='')
            tk.Label(self.gf, text='Расписание ещё не составлено\n\nНажмите «⚙ Сгенерировать расписание»', bg=BG, fg='#7a869e', font=(FONT, 13)).pack(expand=1)
            return
        i = max(self.item.current(), 0)
        display = self.raw if self.edit_base.get() else self.res
        col = {s: PAL[j % len(PAL)] for j, s in enumerate(sorted({s for c in self.D['classes'] for s, _ in c['lessons']}))}
        if cls_mode:
            cr = display[i]; heads = [DN[d] for d in cr['wd']]
            rows = [[((('Окно' if d[k] == 'ОКНО' else d[k]), d[k]) if k < len(d) and d[k] else None) for d in cr['days']]
                    for k in range(self.D['max_per_day'] if self.edit_base.get() else max([len(d) for d in cr['days']] + [1]))]
        else:
            t = self.D['teachers'][i]; U = day_union(self.D); heads = [DN[d] for d in U]
            grid = []
            for day in U:
                cells = [None] * max(self.D['max_per_day'], max((len(ls) for cr in display for ls in cr['days']), default=1))
                for cr in display:
                    if day not in cr['wd'] or cr['name'] not in t['classes']:
                        continue
                    for slot, subject in enumerate(cr['days'][cr['wd'].index(day)]):
                        if tmatch(t, subject):
                            text = f"{subject}\n{cr['name']}"
                            if cells[slot]:
                                text = cells[slot][0] + '\n' + text
                            cells[slot] = (text, subject)
                grid.append(cells)
            rows = [[g[k] for g in grid] for k in range(max((len(g) for g in grid), default=1))]
        g = self.gf
        tk.Label(g, text='№', bg=BLUE, fg='white', font=(FONT, 10, 'bold'), width=4).grid(row=0, column=0, sticky='nsew', padx=1, pady=1)
        for j, hname in enumerate(heads):
            tk.Label(g, text=hname, bg=BLUE, fg='white', font=(FONT, 10, 'bold'), pady=8).grid(row=0, column=j + 1, sticky='nsew', padx=1, pady=1)
            g.columnconfigure(j + 1, weight=1, uniform='c')
        for k, r in enumerate(rows):
            tk.Label(g, text=str(k + 1), bg='#dfe6f5', fg='#35456b', font=(FONT, 10, 'bold')).grid(row=k + 1, column=0, sticky='nsew', padx=1, pady=1)
            for j, c in enumerate(r):
                bg, tx = ('#eaeef8', '') if c is None else (('#cfd5e3', c[0]) if c[1] == 'ОКНО' else (col.get(c[1], '#ffffff'), c[0]))
                lb = tk.Label(g, text=tx, bg=bg, fg='#1e2a44', font=(FONT, 10), pady=9, wraplength=160, cursor='hand2' if cls_mode and self.edit_base.get() else '')
                lb.grid(row=k + 1, column=j + 1, sticky='nsew', padx=1, pady=1)
                if cls_mode and self.edit_base.get(): lb.bind('<Button-1>', lambda e, j=j, k=k: self.cell_click(j, k)); self.cells[(j, k)] = (lb, bg)
        self.info.config(text=('⚠ ' + '; '.join(self.warn)) if self.warn else '✅ Предупреждений нет', foreground='#b36b00' if self.warn else '#2e8b57')

    def cell_click(self, di, k):
        if not self.edit_base.get() or not self.raw:
            return
        cr = self.raw[max(self.item.current(), 0)]
        days = cr['days']
        if di >= len(days):
            return
        if self.sel is None:
            if k < len(days[di]) and days[di][k] and days[di][k] != 'ОКНО':
                self.sel = (di, k)
                self.cells[(di, k)][0].config(bg='#ffc83d')
                self.status.config(text='Выберите позицию назначения')
            return
        a = self.sel
        self.sel = None
        self.status.config(text='')
        try:
            raw = move_lesson(self.D, self.raw, cr['name'], cr['wd'][a[0]], a[1], cr['wd'][di], k)
            self.raw = raw
            self.D['raw'] = raw
            self.recompute()
            self.save()
        except ValueError as error:
            messagebox.showwarning('Перенос невозможен', str(error))
            self.show()

    def generate(self):
        if self.generating:
            return
        snapshot = copy.deepcopy(self.D)
        signature = json.dumps(snapshot, sort_keys=True, ensure_ascii=False)
        result_queue = queue.Queue()
        self.generating = True
        self.generate_button.config(state='disabled')
        self.status.config(text='Составляем расписание…')
        def work():
            try:
                result_queue.put((True, generate_schedule(snapshot)))
            except Exception as error:
                result_queue.put((False, str(error)))
        def collect():
            try:
                ok, result = result_queue.get_nowait()
            except queue.Empty:
                self.after(60, collect)
                return
            self.generating = False
            self.generate_button.config(state='normal')
            self.status.config(text='')
            if json.dumps(self.D, sort_keys=True, ensure_ascii=False) != signature:
                messagebox.showinfo('Данные изменились', 'Учебный план изменился во время генерации. Составьте расписание повторно.')
                return
            if not ok:
                messagebox.showerror('Расписание не составлено', result)
                return
            self.raw = result
            self.D['raw'] = result
            self.edit_base.set(False)
            self.recompute()
            self.save()
            self.status.config(text='Расписание проверено')
            self.nb.select(self.t5)
        threading.Thread(target=work, daemon=True).start()
        self.after(60, collect)

    def print_a4(self):
        if not self.res: messagebox.showinfo('Печать', 'Сначала составьте расписание.'); return
        errors = validate_schedule(self.D, self.res)
        if errors:
            messagebox.showwarning('Печать', 'Сначала исправьте ошибки расписания:\n' + '\n'.join(errors[:5]))
            return
        path = os.path.join(DATA_DIR, 'schedule_print.html')
        try:
            with open(path, 'w', encoding='utf-8') as f:
                f.write(print_html(self.res))
            from pathlib import Path
            webbrowser.open(Path(path).as_uri())
        except OSError as error:
            messagebox.showerror('Печать', str(error))


if __name__ == '__main__':
    App().mainloop()
