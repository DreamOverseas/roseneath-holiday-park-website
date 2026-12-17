import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {exceedsPasswordLimit} from '../src/utils/memberPassword.mjs'

test('new member passwords accept 17–64 ASCII characters and check UTF-8 size',()=>{
  for(const length of [16,17,32,64]) assert.equal(exceedsPasswordLimit('x'.repeat(length)),false)
  assert.equal(exceedsPasswordLimit('x'.repeat(65)),true)
  assert.equal(exceedsPasswordLimit('测'.repeat(24)),false)
  assert.equal(exceedsPasswordLimit('测'.repeat(25)),true)
})

test('membership migration raises the cap without changing other password settings',t=>{
  const dir=mkdtempSync(join(tmpdir(),'rhp-schema-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'schema.json')
  for(const maxLength of [16,64,128]){
    const Password={type:'password',minLength:8,maxLength,private:true,required:true}
    writeFileSync(file,JSON.stringify({attributes:{Password}}))
    const args=['scripts/prepare-member-schema.cjs',file]
    execFileSync(process.execPath,[...args,'--write'])
    execFileSync(process.execPath,args)
    assert.deepEqual(JSON.parse(readFileSync(file)).attributes.Password,
      {...Password,maxLength:Math.max(64,maxLength)})
  }
})
