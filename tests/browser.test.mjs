import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync, readdirSync} from 'node:fs'

const dir = new URL('../src/generated/', import.meta.url)
const read = name => readFileSync(new URL(name,dir),'utf8').replace(/\r\n/g,'\n')
test('browser files match the reviewed Strapi export', () => {
  const files = ['domain.mjs','member-settings.mjs','options.json','schedules.json']
  assert.deepEqual(readdirSync(dir).sort(), [...files,'manifest.json'].sort())
  const hashes = JSON.parse(read('manifest.json'))
  for (const name of files) assert.equal(createHash('sha256').update(read(name)).digest('hex'), hashes[name], name)
})
