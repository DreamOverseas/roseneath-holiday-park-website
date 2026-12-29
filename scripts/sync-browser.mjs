import {execFileSync} from 'node:child_process'
import {mkdtempSync, rmSync, copyFileSync, readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'

const repo = 'DreamOverseas/strapi-media360'
const gh = (...args) => execFileSync('gh',args,{encoding:'utf8'}).trim()
const sha = gh('api','repos/'+repo+'/commits/main','--jq','.sha')
const [run] = JSON.parse(gh('run','list','-R',repo,'-w','verify.yml','-b','main','--commit',sha,'--status','success','--json','databaseId'))
assert(run, 'Latest Strapi main has not passed verification')
const dir = mkdtempSync(join(tmpdir(),'rhp-browser-'))
try {
  gh('run','download',String(run.databaseId),'-R',repo,'-n','roseneath-browser-'+sha,'-D',dir)
  const files = ['domain.mjs','manifest.json','member-settings.mjs','options.json','schedules.json']
  assert.deepEqual(readdirSync(dir).sort(), files)
  for (const file of files) copyFileSync(join(dir,file),join('src/generated',file))
  console.log('Review browser changes from Strapi',sha)
} finally { rmSync(dir,{recursive:true,force:true}) }
