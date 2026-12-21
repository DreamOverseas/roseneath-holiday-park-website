import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'

test('match the 12 Word tables and five signature sections', async () => {
  const server = await createServer({
    configFile:false, server:{middlewareMode:true,hmr:false,watch:null},
    optimizeDeps:{noDiscovery:true}, appType:'custom'
  })
  try {
    const {Schedule}=await server.ssrLoadModule('/src/Components/LicenceGate.jsx')
    const dimensions=[
      [[6,5],[6,2],[9,2]],
      [[13,2],[6,3],[7,2]],
      [[12,2],[6,3],[13,3],[5,3],[7,2],[9,2]],
      [],[]
    ]
    for(const [i,sizes] of dimensions.entries()){
      const html=renderToStaticMarkup(React.createElement(Schedule,{i,a:{package:'E'},update(){}}))
      const tables=[...html.matchAll(/<table .*?<\/table>/gs)]
      assert.equal(tables.length,sizes.length)
      tables.forEach(([table],j)=>{
        const [rows,cols]=sizes[j]
        assert.equal(table.match(/<tr>/g).length,rows)
        assert.equal(table.match(/<th /g).length,cols)
        assert.equal(table.match(/<td>/g).length,cols*(rows-1))
      })
      assert.match(html,/Proposed for Association review/)
      assert.match(html,/signature/i)
      assert.doesNotMatch(html,/ required=""/)
      if(i<3) assert.match(html,/sheet-optional">Optional/)
      if(i===1){
        assert.equal(html.split('mailto:accounts@roseneathholidaypark.au').length-1,2)
        assert.doesNotMatch(html,/<input[^>]*aria-label="[^"]*ID (type|attachment)/i)
      }
      if(i===0){
        for(const pkg of ['', 'A','B','C','D','E']){
          const view=renderToStaticMarkup(React.createElement(Schedule,{i,a:{package:pkg},update(){}}))
          const field=view.match(/<input[^>]+aria-label="Special arrangement inclusions"[^>]*>/)[0]
          assert.match(field,/placeholder="e\.g\./)
          assert.doesNotMatch(field,/required|disabled/)
        }
      }
      if(i===0 || i===2) assert.match(html,/John Du/)
      if(i===1) assert.doesNotMatch(html,/<(?:input|select)[^>]*aria-label="[^"]*partner[^"]*"[^>]*required/i)
      if(i===2){
        assert.equal(html.match(/type="file"/g).length,7)
        assert.equal(html.match(/<select/g).length,16)
        assert.equal(html.match(/<textarea/g).length,12)
        assert.doesNotMatch(html,/<(?:textarea|select)[^>]*required/)
      }
      if(i===0){
        assert.equal(html.match(/type="radio"/g).length,5)
        assert.match(html,/Agreed total/)
      }
    }
  } finally { await server.close() }
})
