import test from 'node:test'
import assert from 'node:assert/strict'
delete process.env.SKOLAONTIME_GROK
delete process.env.SKOLAONTIME_MUSE
const { personal, checkBots, confirmedContact, recipientHandle } = await import('../src/agents')
test('an unconfigured installation has no recipients and cannot launch a bridge', async () => {
  assert.equal(personal.grok.handle, '')
  assert.equal(personal.muse.handle, '')
  assert.equal(confirmedContact("test @test [your owner's own bot] [end-to-end encrypted]", 'grok'), false)
  let ran = false
  await assert.rejects(checkBots(async () => { ran = true; return '' }), /Set SKOLAONTIME/)
  assert.equal(ran,false)
  for(const name of ['user','@','--public','@a @b','@a\n@b']) assert.equal(recipientHandle(name),'')
  assert.equal(recipientHandle(' @test-only '),'@test-only')
})
