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
const props = ['Email','TenantType','FirstName','LastName','ContactString','Contact']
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
  return { pages, tenantType, documentId:id, member }
}

// Older submissions and drafts may still contain ID references.
function registrationAnswers({identity,partnerId,...answers} = {}) {
  return answers
}

function validContact(answers) {
  return Boolean(answers.name?.trim() && answers.phone?.trim() &&
    /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(answers.email || ''))
}

function validAnswers(answers,pages) {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return false
  const allowed = new Set(['name','phone','email'])
  for (const i of pages) {
    for (const field of [...fields[i], 'signature'+i, 'accept'+i]) {
      allowed.add(field.replace('?',''))
    }
  }
  return Object.entries(answers).every(([key,value])=>{
    if (!allowed.has(key)) return false
    if (/^accept\d$/.test(key)) return typeof value === 'boolean'
    if (typeof value !== 'string') return false
    if (!value) return true
    if (imageKeys.includes(key)) return validImage(key,value)
    if (value.length > 2000) return false
    if (key==='package') return ['A','B','C','D','E'].includes(value)
    if (key==='role') return ['None','Occupant','Co-licensee'].includes(value)
    if (/^facility\d+$/.test(key)) return options.facilities.includes(value)
    if (/^work\d_1$/.test(key)) return options.permits.includes(value)
    return true
  })
}

async function processRequest(ctx, action) {
  ctx.set('Cache-Control','no-store')
  const identity = await identify(ctx)
  if (!identity) return ctx.unauthorized()
  const { pages, tenantType, documentId, member } = identity
  if (!pages.length) {
    ctx.body={complete:true}
    return
  }
  const annual=tenantType==='Annual'
  const field=annual?'AnnualLicence2027':'ResidentRules2027'
  const draftField=annual?'AnnualDraft2027':'ResidentDraft2027'
  async function readState() {
    const rows=await table().findMany({where:{documentId},select:['id',field,draftField]})
    const record=rows.map(row=>row[field]).find(item=>item?.answers)
    const draft=rows.map(row=>row[draftField]).filter(item=>item?.revision)
      .sort((a,b)=>b.savedAt.localeCompare(a.savedAt))[0]
    return {record,draft,revision:draft?.revision || record?.revision || record?.submittedAt}
  }
  if (action==='status') {
    const {record,draft,revision}=await readState()
    const answers={
      name:[member.FirstName,member.LastName].filter(Boolean).join(' '),
      phone:String(member.ContactString || member.Contact || ''),
      email:member.Email,
      ...registrationAnswers(record?.answers)
    }
    if (annual && record) {
      const row=await table().findOne({where:{documentId},select:['LicenceImages2027']})
      for (const key of imageKeys) {
        if (answers[key]==='LicenceImages2027.'+key) answers[key]=row?.LicenceImages2027?.[key] || ''
      }
    }
    const complete=Boolean(record?.contactReviewedAt || draft?.contactReviewedAt)
    ctx.body={complete,pages,answers,revision,draft:draft ? {...draft,answers:registrationAnswers(draft.answers)} : null}
    return
  }
  const {answers,page,revision,confirmContact}=ctx.request.body
  const partial=action==='draft'
  if (!validAnswers(answers,pages) || (partial && page!==-1 && !pages.includes(page)))
    return ctx.badRequest('Invalid schedules')
  if ((!partial || confirmContact) && !validContact(answers))
    return ctx.badRequest('Check your name, phone and email.')
  await strapi.db.transaction(async ()=>{
    const current=await readState()
    if (current.revision !== revision) {
      ctx.status=409
      ctx.body={error:'Newer registration available'}
      return
    }
    const now=new Date()
    const savedAt=now.toISOString()
    const nextRevision=crypto.randomUUID()
    const contactReviewedAt=confirmContact ? savedAt :
      current.draft?.contactReviewedAt || current.record?.contactReviewedAt
    if (!partial && !contactReviewedAt) return ctx.badRequest('Review your contact details first.')
    const entry={answers:{...answers},contactReviewedAt,revision:nextRevision}
    const data={}
    if (partial) {
      data[draftField]={...entry,page,savedAt}
    } else {
      const record={...current.record,...entry,tenantType,submittedAt:savedAt}
      data[field]=record
      data[draftField]=null
      if (annual) {
        record.management=record.management || {
          prefilledName:'John Du',date:now.toLocaleDateString('en-AU',{timeZone:'Australia/Melbourne'})
        }
        data.LicenceImages2027={}
        for (const key of imageKeys) {
          if (!answers[key]) continue
          data.LicenceImages2027[key]=answers[key]
          record.answers[key]='LicenceImages2027.'+key
        }
      }
    }
    const result=await table().updateMany({where:{documentId},data})
    if (!result.count) return ctx.badRequest('Membership unavailable')
    ctx.body={complete:!partial,savedAt,revision:nextRevision}
  })
}

module.exports = {
  async session(ctx) {
    ctx.set('Cache-Control','no-store')
    const { email:input, password } = ctx.request.body
    if (typeof input !== 'string' || typeof password !== 'string' || !input.trim() || !password) return ctx.badRequest()
    const entered = input.trim()
    // Use the stored spelling for both password verification and profile retrieval.
    const matches = await members().findMany({
      filters:{ Email:{ $eqi:entered } }, fields:['Email'], status:'published', limit:2
    })
    const member = matches.length === 1 ? matches[0] : matches.length > 1
      ? await members().findFirst({ filters:{ Email:entered }, fields:['Email'], status:'published' })
      : null
    if (!member || member.Email.toLowerCase() !== entered.toLowerCase() ||
      (matches.length > 1 && member.Email !== entered)) return ctx.unauthorized()
    const email = member.Email
    // Delegate password handling to the existing membership controller on this server.
    const check = await fetch('http://127.0.0.1:1337/api/rhp-memberships/verify-password', {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(10000),
      headers:{ 'Content-Type':'application/json', Authorization:ctx.get('authorization') },
      body:JSON.stringify({ email,password })
    })
    if (check.status === 429 || check.status >= 500) {
      ctx.status = check.status === 429 ? 429 : 503
      ctx.body = { error:'Login temporarily unavailable' }
      return
    }
    if (!check.ok) return ctx.unauthorized()
    const data = member.documentId + '.' + (Date.now()+86400000)
    ctx.body = { token:data + '.' + sign(data), email }
  },
  status: ctx => processRequest(ctx,'status'),
  draft: ctx => processRequest(ctx,'draft'),
  submit: ctx => processRequest(ctx,'submit')
}
