const test = require('node:test')
const assert = require('node:assert/strict')
const controller = require('../backend/strapi/src/api/rhp-licence/controllers/rhp-licence')
const fields = require('../backend/strapi/src/api/rhp-licence/fields.json')
const docs = require('../backend/strapi/src/api/rhp-licence/schedules.json')

test('2027 registration, account isolation and repeat login', async t => {
  for (const doc of docs) assert.match(doc[2], /Proposed for Association review/)
  const rows = new Map()
  const member = {documentId:'test',Email:'test@example.org',TenantType:'Annual',FirstName:'A',LastName:'Test',ContactString:'0400000000'}
  global.strapi = {
    config:{ get:()=>['test-only'] },
    documents:()=>({findMany:()=>[member],findOne:()=>member}),
    db:{transaction:fn=>fn(),query:()=>({
      findOne:({where})=>rows.get(where.documentId),
      findMany:({where})=>[rows.get(where.documentId) || {}],
      updateMany:({where,data})=>{
        assert.equal(where.documentId,member.documentId)
        const previous = rows.get(where.documentId)
        rows.set(where.documentId,{...previous,...data})
        return {count:1}
      }
    })}
  }
  t.after(()=>delete global.strapi)
  t.mock.method(global,'fetch',async (_,opts)=>{
    const {email,password}=JSON.parse(opts.body)
    assert.equal(email,member.Email)
    if(password==='limited') return {ok:false,status:429}
    if(password==='unavailable') return {ok:false,status:500}
    return {ok:password==='test',status:password==='test'?200:401}
  })
  let token
  async function call(action,body={}) {
    const ctx={request:{body:{email:member.Email,...body}},set(){},get:()=> 'Bearer '+token,
      unauthorized:()=>ctx.body=401,badRequest:()=>ctx.body=400}
    await controller[action](ctx)
    return ctx.body
  }
  assert.equal(await call('session',{password:'wrong'}),401)
  assert.equal(await call('session',{password:'test '}),401)
  assert.equal((await call('session',{email:' Test@Example.org ',password:'test'})).email,member.Email)
  for(const [password,status] of [['limited',429],['unavailable',503]]){
    const ctx={request:{body:{email:member.Email,password}},set(){},get:()=>''}
    await controller.session(ctx)
    assert.equal(ctx.status,status)
    assert.equal(ctx.body.token,undefined)
  }
  token=(await call('session',{password:'test'})).token
  assert.equal(await call('status',{email:'other@example.org'}),401)
  assert.deepEqual((await call('status')).pages,[0,1,2,3,4])
  const answers=Object.fromEntries(fields.flat().filter(k=>!k.endsWith('?')).map(k=>[k,'test']))
  const jpeg='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACv/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AP//Z'
  for(const key of ['plan','photo0','photo1','photo2','photo3','photo4','photo5']) answers[key]=jpeg
  Object.assign(answers,{occupant0_0:'Test',work3_2:'Pending',note4:'Clear',evidence11:'Ref',package:'A',email:member.Email,start:'2027-01-01',expiry:'2027-12-31',due:'2027-01-01'})
  for(let i=0;i<5;i++){
    answers['signature'+i]='Test'
    answers['accept'+i]=true
  }
  const contact={name:'A Test',phone:'0400000000',email:member.Email}
  assert.deepEqual((await call('status')).answers,contact)
  for(const key of Object.keys(contact)){
    assert.equal(await call('submit',{confirmContact:true,answers:{...contact,[key]:''}}),400)
  }
  assert.equal(await call('submit',{answers:contact}),400)
  for(const change of [{photo0:'not an image'},{plan:''},{facility1:'unknown'},{work1_1:'bad choice'}]){
    assert.equal(await call('submit',{answers:{...answers,...change}}),400)
  }
  assert.equal(rows.size,0)
  for (const value of [null,'null',' null ','']) {
    rows.set('test',{AnnualLicence2027:value})
    assert.equal((await call('status')).complete,false)
  }
  assert.equal(await call('draft',{page:9,answers:{}}),400)
  assert.equal(await call('draft',{page:1,answers:{unexpected:'value'}}),400)
  assert.equal(await call('draft',{page:2,answers:{photo0:'invalid'}}),400)
  const partial={site:'TEST',photo0:jpeg,accept0:false}
  for(const key of ['identity','partnerId']){
    assert.equal(await call('draft',{page:1,answers:{[key]:'private'}}),400)
  }
  const first=await call('draft',{page:2,answers:partial})
  assert.ok(first.revision)
  token=(await call('session',{password:'test'})).token
  const restored=await call('status')
  assert.equal(restored.complete,false)
  assert.deepEqual(restored.draft.answers,partial)
  assert.equal(restored.draft.page,2)
  const back=await call('draft',{page:1,answers:partial,revision:first.revision})
  assert.equal((await call('status')).draft.page,1)
  assert.equal((await call('draft',{page:0,answers:{},revision:first.revision})).error,'Newer registration available')
  assert.equal((await call('submit',{answers,revision:first.revision,confirmContact:true})).error,'Newer registration available')
  assert.equal(await call('submit',{answers:partial,revision:back.revision}),400)
  assert.ok((await call('submit',{answers,revision:back.revision,confirmContact:true})).complete)
  assert.equal(rows.get('test').AnnualDraft2027,null)
  assert.ok((await call('draft',{page:2,answers:partial})).error)
  token=(await call('session',{password:'test'})).token
  assert.ok((await call('status')).complete)
  const saved=await call('status')
  assert.equal(saved.answers.photo0,jpeg)
  assert.ok((await call('submit',{answers:{...saved.answers,site:'modified'},revision:saved.revision})).complete)
  assert.equal((await call('status')).answers.site,'modified')
  assert.equal(rows.size,1)
  rows.get('test').AnnualLicence2027=null
  assert.ok((await call('submit',{confirmContact:true,answers:{...answers,package:'E',specialTotal:'4000'}})).complete)
  assert.equal(rows.get('test').AnnualLicence2027.answers.package,'E')
  member.TenantType='Permanent'
  assert.deepEqual((await call('status')).pages,[4])
  const resident=await call('draft',{page:4,answers:{accept4:false}})
  assert.equal((await call('status')).draft.page,4)
  assert.ok((await call('submit',{confirmContact:true,answers:{...contact,accept4:true,signature4:'Test'},revision:resident.revision})).complete)
  assert.equal(rows.get('test').ResidentDraft2027,null)
  assert.equal(rows.size,1)
  assert.equal(rows.get('test').AnnualLicence2027.answers.package,'E')
  assert.equal(rows.get('test').AnnualLicence2027.management.prefilledName,'John Du')
  assert.equal(rows.get('test').LicenceImages2027.photo0,jpeg)
  assert.equal(rows.get('test').ResidentRules2027.answers.signature4,'Test')
  rows.get('test').ResidentRules2027='null'
  assert.deepEqual((await call('status')).pages,[4])
  assert.ok((await call('submit',{confirmContact:true,answers:contact})).complete)
  assert.deepEqual(rows.get('test').ResidentRules2027.answers,contact)
  member.TenantType='Guest'
  assert.ok((await call('status')).complete)
})
