import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { base, connected, type Link } from '../src/api'
import { activeTerm, prague } from '../src/model'

type Parameter = { name: string; in: string; required?: boolean }
type Schema = {
  paths: Record<string, { get?: { parameters: Parameter[] } }>
  components: { schemas: Record<string, { properties?: Record<string, unknown>; enum?: string[] }> }
}

const url = base + '/swagger/v1/swagger.json'
const file = process.argv[2]
const schema: Schema = file
  ? JSON.parse(await readFile(file, 'utf8'))
  : await (async () => {
      const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20000) })
      if (!response.ok) throw new Error('Public API schema returned HTTP ' + response.status)
      return response.json()
    })()
const tested = new Set<string>()
function check(path: string, names: string[]) {
  const operation = schema.paths[path]?.get
  assert.ok(operation, 'Missing GET ' + path)
  const parameters = operation.parameters.filter((p) => p.in === 'query')
  for (const name of names)
    assert.ok(
      parameters.some((p) => p.name === name),
      'Unknown ' + name + ' for ' + path,
    )
  for (const p of parameters) if (p.required) assert.ok(names.includes(p.name), 'Missing required ' + p.name)
  tested.add(path)
}
const fake: Link = {
  student: 'testStudent',
  scope: 'fixture',
  messages: true,
  token: { access: 'fake', expires: Date.now() + 3600_000 },
}
const reader = connected(
  fake,
  { read: async () => fake, lock: (fn) => fn(), write: async () => assert.fail('unexpected write') },
  async (input, init) => {
    const request = new Request(input, init)
    assert.equal(request.method, 'GET')
    const target = new URL(request.url)
    assert.equal(target.origin, new URL(base).origin)
    check(target.pathname.replace(/^\/solapi/, '').replace('/testStudent/', '/{studentId}/'), [
      ...target.searchParams.keys(),
    ])
    return Response.json({})
  },
)
const term = activeTerm([], prague().day)
for (const section of ['grades', 'periods', 'homework', 'timetable', 'attendance', 'messages'] as const)
  await reader.read(section)
await reader.read('grades', { term: { ...term, id: 'example' } })
check('/api/v1/user', [])
check('/api/v1/messages/received/{messageId}', [])
const fields = {
  UserInfoResponse: ['userUID', 'personID', 'userType', 'children', 'fullName'],
  'User.UserInfoChild': ['id', 'displayName', 'className'],
  'Marks.MarksSubject': ['subject', 'marks', 'averageTextType', 'averageText'],
  'Marks.Mark': ['markText', 'weight', 'valueToAverage', 'editDate', 'markDate'],
  'Marks.Semester': ['id', 'dateFrom', 'dateTo'],
  'Timetable.ScheduledHour': ['scheduledHourId', 'beginTime', 'endTime', 'rooms', 'teachers', 'hourType'],
  'Timetable.Evaluation': ['entred', 'theme', 'valueToDisplay'],
  'Homeworks.Homework': ['stateHomeWork', 'dateEnd', 'dateEndStudent', 'name', 'content'],
  'Absences.AbsenceInSubject': ['absenceAll', 'numberOfHours', 'allowedAbsencePercentage'],
}
for (const [name, keys] of Object.entries(fields)) {
  const object = schema.components.schemas['SOL.API.Models.' + name]
  for (const key of keys) assert.ok(object?.properties?.[key], name + '.' + key + ' missing')
}
assert.ok(schema.components.schemas['SOL.API.Models.Homeworks.HomeworksFilterState'].enum?.includes('all'))
console.log(
  'Public Škola Online schema verified against ' +
    tested.size +
    ' GET routes and ' +
    Object.keys(fields).length +
    ' data models. No account requested.',
)
