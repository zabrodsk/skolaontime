// Fictional API responses for both clients. No network or school account involved.
import { writeFileSync } from 'node:fs'
const catalog = [
  ['M', 'Matematika', 'Jana Procházková', 'B 201'],
  ['ČJ', 'Český jazyk', 'Eliška Krátká', 'A 103'],
  ['FY', 'Fyzika', 'Jan Dvořák', 'B 204'],
  ['AJ', 'Angličtina', 'Marek Růžička', 'A 308'],
  ['D', 'Dějepis', 'Alena Malá', 'A 206'],
  ['BI', 'Biologie', 'Tereza Zelená', 'B 310'],
  ['IVT', 'Informatika', 'Jiří Dlouhý', 'C 108'],
  ['TV', 'Tělesná výchova', 'Václav Hájek', 'Tělocvična'],
  ['CH', 'Chemie', 'Tereza Zelená', 'B 306'],
  ['Z', 'Zeměpis', 'Jan Dvořák', 'A 204'],
]
const day = (n) => new Date(Date.UTC(2026, 9, 14 + n)).toISOString().slice(0, 10)
const at = (n, t = '00:00') => day(n) + 'T' + t + ':00'
const subj = catalog.map(([abbrev, name], i) => ({ id: 's' + i, abbrev, name }))
const teachers = catalog.map(([, , displayName], i) => ({ id: 't' + i, displayName }))
const times = [
  ['08:00', '08:45'],
  ['08:55', '09:40'],
  ['09:55', '10:40'],
  ['10:50', '11:35'],
  ['11:45', '12:30'],
  ['13:15', '14:00'],
  ['14:10', '14:55'],
]
const timetable = [
  [1, 0, 9, 4, 3, 7, 7],
  [6, 0, 1, 3, 8, 2],
  [0, 1, 2, 3, 5, 4, 6],
  [9, 0, 3, 8, 1, 7],
  [5, 4, 6, 0, 1],
]
const schedule = {
  days: timetable.map((ids, x) => ({
    date: at(x - 2),
    schedules: ids.map((s, i) => ({
      scheduledHourId: x + '-' + i,
      scheduledHourOrder: i,
      lessonIdFrom: String(i),
      lessonIdTo: String(i),
      beginTime: at(x - 2, times[i][0]),
      endTime: at(x - 2, times[i][1]),
      hourType: {
        description:
          x === 2 && i === 4
            ? 'Suplovaná hodina'
            : x === 2 && i === 5
              ? 'Odpadá'
              : x === 1 && i === 2
                ? 'Změna učebny'
                : 'Výuka',
      },
      subject: subj[s],
      rooms: [{ abbrev: catalog[s][3] }],
      teachers: [teachers[x === 2 && i === 4 ? 8 : s]],
      description:
        x === 2
          ? [
              'Kvadratické funkce',
              'Karel Čapek a jeho dílo',
              'Pohyb tělesa po kružnici',
              'Conditional sentences',
              'Stavba buňky',
              'Průmyslová revoluce',
              'Třídění dat',
            ][i]
          : '',
    })),
    evaluations:
      x === 4
        ? [
            {
              evaluationId: 'test1',
              scheduledHourId: '4-3',
              lessonId: '3',
              theme: 'Písemka z funkcí',
              comment: 'Zopakovat grafy a průsečíky s osami.',
              entred: false,
            },
          ]
        : [],
  })),
}
const sets = [
  [
    [-1, 2, 5, 'Kvadratické rovnice'],
    [-5, 1, 2, 'Grafy funkcí'],
    [-14, 3, 3, 'Soustavy rovnic'],
    [-22, 1, 1, 'Domácí úkol'],
  ],
  [
    [-2, 1, 3, 'Čtenářský deník'],
    [-7, 2, 4, 'Diktát'],
    [-13, 1, 2, 'Sloh'],
  ],
  [
    [-5, 2, 4, 'Zrychlený pohyb'],
    [-14, 1, 2, 'Měření rychlosti'],
    [-20, 2, 2, 'Vektory'],
  ],
  [
    [0, 1, 2, 'Speaking'],
    [-5, 1, 5, 'Vocabulary'],
    [-12, 2, 3, 'Grammar quiz'],
  ],
  [
    [-7, 1, 4, 'Renesance'],
    [-15, 2, 3, 'Objevitelské cesty'],
  ],
  [
    [-2, 2, 2, 'Stavba listu'],
    [-9, 1, 3, 'Mikroskopování'],
  ],
  [
    [-1, 1, 5, 'Algoritmy'],
    [-7, 1, 4, 'Datové typy'],
  ],
  [[-5, 1, 1, 'Atletika']],
  [
    [-8, 3, 4, 'Názvosloví'],
    [-12, 2, 3, 'Prvky'],
    [-23, 1, 1, 'Laboratorní práce'],
  ],
  [
    [-7, 2, 2, 'Evropa'],
    [-15, 1, 2, 'Slepá mapa'],
  ],
]
const grades = {
  subjects: sets.map((set, s) => ({
    subject: subj[s],
    teachers: [teachers[s]],
    averageTextType: 'marks',
    averageText: (set.reduce((a, [, v, w]) => a + v * w, 0) / set.reduce((a, [, , w]) => a + w, 0))
      .toFixed(2)
      .replace('.', ','),
    marks: set.map(([d, v, weight, theme], i) => ({
      id: s + '-' + i,
      markDate: at(d),
      editDate: at(d, s === 3 ? '09:22' : s === 0 ? '15:00' : '10:00'),
      theme,
      markText: String(v),
      weight,
      teacherId: teachers[s].id,
      valueToAverage: String(v),
      subjectId: subj[s].id,
      isPoints: false,
      isPercents: false,
    })),
  })),
}
const tasks = {
  homeworks: [
    [
      0,
      0,
      'Pracovní list k funkcím',
      'Vyřeš příklady 3 až 6. U každé funkce zakresli graf a vyznač průsečíky s osami.',
      '18:00',
    ],
    [
      3,
      1,
      'Essay: My hometown',
      'Write 180 to 220 words about a place you know well. Include one example of a conditional sentence.',
      '10:00',
    ],
    [1, 2, 'Přečíst Bílou nemoc', 'Připrav si jednu otázku k závěru dramatu.', '12:00'],
    [6, 5, 'Dokončit projekt', 'Doplň testy pro vstupy v opačném pořadí.', '08:00'],
    [2, -1, 'Protokol z měření', 'Zapiš výsledky do tabulky.', '10:00'],
  ].map(([s, d, name, content, time], i) => ({
    id: 'task' + i,
    subject: subj[s],
    dateEnd: at(d, time),
    name,
    content,
    done: i === 4,
    stateHomeWork: i === 4 ? 'fulfilled' : 'awaitingElaboration',
  })),
}
const attendance = {
  subjects: [
    [2, 24],
    [1, 20],
    [3, 14],
    [1, 18],
    [0, 12],
    [2, 11],
    [0, 14],
    [3, 16],
    [1, 12],
    [0, 12],
  ].map(([absenceAll, numberOfHours], i) => ({
    subject: subj[i],
    absenceAll,
    numberOfHours,
    absenceAllPercentage: (100 * absenceAll) / numberOfHours,
    numberOfExcused: absenceAll,
    numberOfUnexcused: 0,
    allowedAbsencePercentage: [2, 7].includes(i) ? 25 : null,
  })),
}
const messages = {
  messages: [
    {
      id: 'm1',
      title: 'Exkurze do planetária',
      text: 'Ve čtvrtek se sejdeme v 8:00 před školou. Vstupenky jsou zajištěné, vezměte si svačinu a jízdenku.',
      sender: { name: 'Jan Dvořák' },
      read: false,
      sentDate: at(-1, '14:05'),
    },
    {
      id: 'm2',
      title: 'Konzultace k projektu',
      text: 'V pátek po vyučování budu v C 108. Přineste si rozpracovaný projekt.',
      sender: { name: 'Jiří Dlouhý' },
      read: true,
      sentDate: at(-2, '11:00'),
    },
  ],
}
const terms = {
  semester: [
    { id: 'one', name: '1. pololetí', dateFrom: '2026-09-01T00:00:00', dateTo: '2027-01-31T00:00:00' },
  ],
}
const profile = {
  userUID: 'demo',
  personID: 'demo1',
  userType: 'student',
  fullName: 'Alex Nový',
  class: { name: '2. A' },
  schoolOrganizationName: 'Ukázkové gymnázium',
}
writeFileSync(
  new URL('../Shared/Demo.json', import.meta.url),
  JSON.stringify(
    { now: at(0, '10:17'), profile, terms, schedule, grades, tasks, attendance, messages },
    null,
    2,
  ) + '\n',
)
