'use strict'
const crypto = require('node:crypto')
const fields = require('../fields.json')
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

function valid(a, pages) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return false
  const allowed = new Set()
  for (const i of pages) {
    for (const field of [...fields[i], 'signature'+i, 'accept'+i]) {
      const key = field.replace('?','')
      allowed.add(key)
      if (key === 'accept'+i) {
        if (a[key] !== true) return false
      } else if (!field.endsWith('?') || a[key] !== undefined) {
        if (typeof a[key] !== 'string' || a[key].length > 2000 ||
            (!field.endsWith('?') && !a[key].trim())) return false
      }
    }
  }
  if (Object.keys(a).some(k => !allowed.has(k))) return false
  if (!pages.includes(0)) return true
  const date = s => /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s))
  return ['A','B','C','D','E'].includes(a.package) &&
    (a.package !== 'E' || (Number(a.specialTotal)>0 && a.inclusions?.trim())) &&
    date(a.start) && date(a.expiry) && date(a.due) && a.start <= a.expiry &&
    /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.email) &&
    ['None','Occupant','Co-licensee'].includes(a.role) &&
    (a.role === 'None' || [a.partner,a.contact,a.residence,a.partnerId].every(v=>v?.trim())) &&
    (a.role !== 'Co-licensee' || !!a.coSignature?.trim())
}

async function processRequest(ctx, submit) {
  ctx.set('Cache-Control','no-store')
  const identity = await identify(ctx)
  if (!identity) return ctx.unauthorized()
  const { pages, tenantType, documentId } = identity
  const field = tenantType === 'Annual' ? 'AnnualLicence2027' : 'ResidentRules2027'
  const existing = () => table().findOne({
    where: { documentId, [field]: { $notNull: true } }, select: ['id']
  })
  if (!pages.length || await existing()) {
    ctx.body = { complete:true }
    return
  }
  if (!submit) {
    ctx.body = { complete:false, pages }
    return
  }
  const answers = ctx.request.body.answers
  if (!valid(answers,pages)) return ctx.badRequest('Incomplete schedules')
  // Keep draft and published membership rows together without publishing unrelated edits.
  const record = { tenantType, answers, submittedAt:new Date().toISOString() }
  const result = await table().updateMany({
    where: { documentId, [field]: { $null:true } },
    data: { [field]:record }
  })
  if (!result.count && !await existing()) return ctx.badRequest('Membership unavailable')
  ctx.body = { complete:true }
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
  status: ctx => processRequest(ctx,false),
  submit: ctx => processRequest(ctx,true)
}
