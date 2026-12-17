'use strict'
const crypto = require('node:crypto')
const fields = require('../fields.json')
const options = require('../options.json')
const imageKeys = ['plan', ...Array.from({length:6}, (_,i)=>'photo'+i)]
function validImage(key, value) {
  if (typeof value !== 'string' || value.length > (key==='plan'?230000:98000) ||
      !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return false
  const jpeg=Buffer.from(value.slice(23),'base64')
  if (jpeg.length<100 || jpeg.readUInt16BE(0)!==0xffd8 || jpeg.readUInt16BE(jpeg.length-2)!==0xffd9) return false
  // Inspect the JPEG frame dimensions before accepting the inline preview.
  for(let p=2;p+9<jpeg.length && jpeg[p]===255;){
    const marker=jpeg[p+1], size=jpeg.readUInt16BE(p+2)
    if(size<2 || p+size+2>jpeg.length) return false
    if(marker===0xc0 || marker===0xc2){
      const height=jpeg.readUInt16BE(p+5),width=jpeg.readUInt16BE(p+7)
      return size>=11 && height>0 && width>0 && Math.max(height,width)<=2400
    }
    p+=2+size
  }
  return false
}
const table = () => strapi.db.query('api::rhp-membership.rhp-membership')
const members = () => strapi.documents('api::rhp-membership.rhp-membership')
const props = ['Email', 'TenantType']
const sign = data => crypto.createHmac('sha256', strapi.config.get('server.app.keys')[0])
  .update('rhp-licence:' + data).digest('hex')

async function identify(ctx) {
  const token = ctx.get('authorization').replace(/^Bearer /, '')
  const [id, expiry, mac] = token.split('.')
  if (!(Number(expiry) > Date.now()) || sign(id + '.' + expiry) !== mac) return
  const member = await members().findOne({ documentId: id, status: 'published', fields: props })
  if (!member || member.Email !== ctx.request.body.email) return
  const tenantType = member.TenantType
  const pages = tenantType === 'Annual' ? [0,1,2,3,4] : tenantType === 'Permanent' ? [4] : []
  return { pages, tenantType, documentId:id }
}

function valid(a, pages, partial=false) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return false
  const allowed = new Set()
  for (const i of pages) {
    for (const field of [...fields[i], 'signature'+i, 'accept'+i]) {
      const key = field.replace('?','')
      allowed.add(key)
      if (partial && (a[key]===undefined || a[key]==='')) continue
      if (imageKeys.includes(key)) {
        if (!validImage(key,a[key])) return false
      } else if (key === 'accept'+i) {
        if (partial ? typeof a[key] !== 'boolean' : a[key] !== true) return false
      } else if (!field.endsWith('?') || a[key] !== undefined) {
        if (typeof a[key] !== 'string' || a[key].length > 2000 ||
            (!partial && !field.endsWith('?') && !a[key].trim())) return false
      }
    }
  }
  if (Object.keys(a).some(k => !allowed.has(k))) return false
  if (partial || !pages.includes(0)) return true
  const date = s => /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s))
  return ['A','B','C','D','E'].includes(a.package) &&
    (a.package !== 'E' || Number(a.specialTotal)>0) &&
    date(a.start) && date(a.expiry) && date(a.due) && a.start <= a.expiry &&
    /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.email) &&
    (!a.role || ['None','Occupant','Co-licensee'].includes(a.role)) &&
    Object.entries(a).every(([key,value])=>{
      if (!value) return true
      if (/^facility\d+$/.test(key)) return options.facilities.includes(value)
      if (/^work\d_1$/.test(key)) return options.permits.includes(value)
      return true
    })
}

async function processRequest(ctx, action) {
  ctx.set('Cache-Control','no-store')
  const identity = await identify(ctx)
  if (!identity) return ctx.unauthorized()
  const { pages, tenantType, documentId } = identity
  const field = tenantType === 'Annual' ? 'AnnualLicence2027' : 'ResidentRules2027'
  // JSON null can be stored as non-NULL text by the Strapi editor.
  // Preserve any non-empty draft or published submission.
  async function existing() {
    const rows = await table().findMany({where:{documentId},select:['id',field]})
    return rows.some(row=>{
      const value = row[field]
      return value != null && !(typeof value === 'string' && ['', 'null'].includes(value.trim()))
    })
  }
  if (!pages.length || await existing()) {
    ctx.body = { complete:true }
    return
  }
  const draftField = tenantType==='Annual' ? 'AnnualDraft2027' : 'ResidentDraft2027'
  async function loadDraft() {
    const rows=await table().findMany({where:{documentId},select:['id',draftField]})
    return rows.map(row=>row[draftField]).filter(d=>d?.revision && pages.includes(d.page))
      .sort((a,b)=>b.savedAt.localeCompare(a.savedAt))[0] || null
  }
  if (action==='status') {
    ctx.body = { complete:false, pages, draft:await loadDraft() }
    return
  }
  const {answers,page,revision}=ctx.request.body
  const partial=action==='draft'
  if ((partial && !pages.includes(page)) || !valid(answers,pages,partial))
    return ctx.badRequest('Invalid schedules')
  // Ensure two open tabs cannot silently replace newer work.
  async function save(data,response) {
    await strapi.db.transaction(async ()=>{
      if (await existing()) {
        ctx.body={complete:true}
        return
      }
      const current=await loadDraft()
      if (current?.revision !== revision) {
        ctx.status=409
        ctx.body={error:'Newer draft available'}
        return
      }
      const result=await table().updateMany({where:{documentId},data})
      if (!result.count) return ctx.badRequest('Membership unavailable')
      ctx.body=response
    })
  }
  if (partial) {
    const stamp={savedAt:new Date().toISOString(),revision:crypto.randomUUID()}
    return save({[draftField]:{...stamp,answers,page}}, {complete:false,...stamp})
  }
  // Keep draft and published membership rows together without publishing unrelated edits.
  const submittedAt = new Date()
  const record = { tenantType, answers:{...answers}, submittedAt:submittedAt.toISOString() }
  const data = { [field]:record }
  if (pages.includes(2)) {
    record.management = {
      prefilledName:'John Du',
      date:submittedAt.toLocaleDateString('en-AU',{timeZone:'Australia/Melbourne'})
    }
    data.LicenceImages2027 = {}
    for (const key of imageKeys) {
      data.LicenceImages2027[key] = answers[key]
      record.answers[key] = 'LicenceImages2027.'+key
    }
  }
  data[draftField]=null
  return save(data,{complete:true})
}

module.exports = {
  async session(ctx) {
    ctx.set('Cache-Control','no-store')
    const { email, password } = ctx.request.body
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) return ctx.badRequest()
    // Delegate password handling to the existing membership controller on this server.
    const check = await fetch('http://127.0.0.1:1337/api/rhp-memberships/verify-password', {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(10000),
      headers:{ 'Content-Type':'application/json', Authorization:ctx.get('authorization') },
      body:JSON.stringify({ email,password })
    })
    if (!check.ok) return ctx.unauthorized()
    const member = await members().findFirst({ filters:{ Email:email }, fields:props, status:'published' })
    if (!member) return ctx.unauthorized()
    const data = member.documentId + '.' + (Date.now()+86400000)
    ctx.body = { token:data + '.' + sign(data) }
  },
  status: ctx => processRequest(ctx,'status'),
  draft: ctx => processRequest(ctx,'draft'),
  submit: ctx => processRequest(ctx,'submit')
}
