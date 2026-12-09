import copy
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scheduler_core import normalize_data, generate_schedule, validate_schedule, apply_subs, move_lesson, parse_lessons, warnings


def fixture():
    return dict(days=[0, 1], max_per_day=3, classes=[dict(name=n, days=[0, 1], lessons=[['Математика', 2]]) for n in ['А', 'Б']], teachers=[dict(name='Учитель', subjects=['Математика'], classes=['А', 'Б'], max_hours=2, pref_days=[0, 1])], subs=[], raw=None)


def raw_fixture():
    return [dict(name='А', wd=[0, 1], days=[['Математика'], ['Математика']]), dict(name='Б', wd=[0, 1], days=[[None, 'Математика'], [None, 'Математика']])]


class SchedulerTests(unittest.TestCase):
    def test_old_json(self):
        d = normalize_data(dict(classes=[dict(name='9А', lessons=[['Математика', 5]])], teachers=[]))
        self.assertEqual(d['schema_version'], 3)
        self.assertEqual(d['classes'][0]['days'], [0, 1, 2, 3, 4])

    def test_reject_invalid(self):
        for mutate in [lambda d: d.update(days=[]), lambda d: d['classes'][0].update(days=[8]), lambda d: d['classes'][0].update(lessons=[['Математика', 1.5]]), lambda d: d['classes'][1].update(name='а'), lambda d: d.update(raw=[])]:
            d = fixture()
            mutate(d)
            with self.assertRaises(ValueError):
                normalize_data(d)

    def test_parse(self):
        self.assertEqual(parse_lessons('Математика: 5\nИстория'), [['Математика', 5], ['История', 1]])
        for text in ['История: 0', ': 3', 'История: abc']:
            with self.assertRaises(ValueError):
                parse_lessons(text)

    def test_shared_teacher_many_seeds(self):
        for seed in range(20):
            d = fixture()
            self.assertEqual(validate_schedule(d, generate_schedule(d, seed=seed), True), [])

    def test_dense(self):
        d = fixture()
        d.update(days=list(range(5)), max_per_day=6)
        d['classes'] = [dict(name=f'К{c}', days=list(range(5)), lessons=[[f'П{s}', 5] for s in range(6)]) for c in range(6)]
        d['teachers'] = [dict(name=f'У{s}', subjects=[f'П{s}'], classes=[c['name'] for c in d['classes']], max_hours=6, pref_days=list(range(5))) for s in range(6)]
        raw = generate_schedule(d, seed=77)
        self.assertEqual(validate_schedule(d, raw, True), [])
        self.assertEqual(sum(bool(s) for c in raw for ls in c['days'] for s in ls), 180)

    def test_impossible_does_not_mutate(self):
        d = fixture()
        d['raw'] = raw_fixture()
        d['teachers'][0]['max_hours'] = 1
        before = copy.deepcopy(d)
        with self.assertRaises(ValueError):
            generate_schedule(d)
        self.assertEqual(d, before)

    def test_ambiguous(self):
        d = fixture()
        other = copy.deepcopy(d['teachers'][0])
        other['name'] = 'Другой'
        d['teachers'].append(other)
        with self.assertRaises(ValueError):
            generate_schedule(d)

    def test_cancellations_preserve_numbers(self):
        d = fixture()
        d['classes'][0]['lessons'].append(['История', 1])
        d['teachers'].append(dict(name='Историк', subjects=['История'], classes=['А'], max_hours=3, pref_days=[0, 1]))
        raw = [dict(name='А', wd=[0, 1], days=[['Математика', 'Математика', 'История'], []])]
        d['subs'] = [dict(teacher='Учитель', day=0, lesson=k, mode='remove') for k in [1, 2]]
        out = apply_subs(d, raw)
        self.assertEqual(out[0]['days'][0], [None, None, 'История'])
        self.assertEqual(raw[0]['days'][0], ['Математика', 'Математика', 'История'])

    def test_move_conflict_and_valid(self):
        d, raw = fixture(), raw_fixture()
        before = copy.deepcopy(raw)
        with self.assertRaises(ValueError):
            move_lesson(d, raw, 'А', 0, 0, 0, 1)
        self.assertEqual(raw, before)
        out = move_lesson(d, raw, 'А', 0, 0, 0, 2)
        self.assertEqual(out[0]['days'][0], [None, None, 'Математика'])
        self.assertEqual(validate_schedule(d, out, True), [])

    def test_duplicate_subject_counts_merge(self):
        d = fixture()
        d['classes'][0]['lessons'].append(['математика', 1])
        self.assertEqual(normalize_data(d)['classes'][0]['lessons'], [['Математика', 3]])

    def test_missing_teachers_notices(self):
        d = fixture()
        d['teachers'] = []
        out = generate_schedule(d, seed=3)
        self.assertEqual(len(warnings(d, out)), 2)


if __name__ == '__main__':
    unittest.main()
