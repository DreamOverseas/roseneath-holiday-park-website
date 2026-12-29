import test from 'node:test'
import assert from 'node:assert/strict'
import {exceedsPasswordLimit} from '../src/utils/memberPassword.mjs'

test('new member passwords accept 17–64 ASCII characters and check UTF-8 size',()=>{
  for(const length of [16,17,32,64]) assert.equal(exceedsPasswordLimit('x'.repeat(length)),false)
  assert.equal(exceedsPasswordLimit('x'.repeat(65)),true)
  assert.equal(exceedsPasswordLimit('测'.repeat(24)),false)
  assert.equal(exceedsPasswordLimit('测'.repeat(25)),true)
})

