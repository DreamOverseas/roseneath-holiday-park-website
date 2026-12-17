import Cookies from 'js-cookie'
import React, {useState, useEffect, useRef} from 'react'
import docs from '../../backend/strapi/src/api/rhp-licence/schedules.json'
import fields from '../../backend/strapi/src/api/rhp-licence/fields.json'
import '../Css/Licence.css'

const [fees, people, site] = docs
const labels = [
  ['Site number','Licensee','Licence commencement','Expiry','Holiday package','Agreed total (AUD)',... [58,60,62,64,66].map(i=>fees[i])],
  [7,9,11,13,15,17,27,19,21,23,25,42].map(i=>people[i]).concat(people.slice(30,34).join(' • ')),
  ['Owner',...[7,9,11,13,15,17,19,21,23,25].map(i=>site[i]),
    ...site.slice(31,36).map(s=>s+' — distance (m) / obstruction or notes'),
    'Dimensioned plan reference', ...site.slice(41,53).map(s=>s+' — present / working / N/A and evidence'),
    site.slice(55,58).join(' • '), ...site.slice(62,68).map(s=>s+' — dated photo reference')]
]
const packages = [10,15,20,25,30].map(i=>fees.slice(i,i+4).join(' · '))
const choices = {package:packages, role:['None','Occupant','Co-licensee']}
const types = {email:'email', start:'date', expiry:'date', due:'date', specialTotal:'number'}

async function request(action,email,answers) {
  const res = await fetch(import.meta.env.VITE_CMS_ENDPOINT+'/api/rhp-licence/'+action,{
    method:'POST', headers:{'Content-Type':'application/json',Authorization:'Bearer '+Cookies.get('licenceSession')},
    body:JSON.stringify({email,answers})
  })
  if (!res.ok) throw Error(res.status===401 ? 'Please log out and sign in again.' : 'Unable to verify your registration. Please try again.')
  return res.json()
}

export default function LicenceGate({email,tenant,children}) {
  if (!["Annual","Permanent"].includes(tenant)) return children
  return <Registration email={email}>{children}</Registration>
}

function Registration({email,children}) {
  const [status,setStatus]=useState(null)
  const [step,setStep]=useState(0)
  const [a,set]=useState({email})
  const [error,fail]=useState('')
  const [busy,wait]=useState(false)
  const [retry,reload]=useState(0)
  const top=useRef(null)
  useEffect(()=>{
    let active=true
    fail('')
    request('status',email).then(s=>active && setStatus(s)).catch(e=>active && fail(e.message))
    return ()=>{active=false}
  },[email,retry])
  useEffect(()=>{if(status?.pages) top.current?.scrollIntoView({block:'start'})},[step,status])
  if(status?.complete===true) return children
  if(!status?.pages) return <div className="licence">{error || 'Checking registration…'} {error && <button onClick={()=>reload(retry+1)}>Retry</button>}</div>
  const i=status.pages[step], d=docs[i], last=step===status.pages.length-1
  const update=(key,value)=>{
    const next={...a,[key]:value}
    if(key==='package' && value!=='E'){delete next.specialTotal;delete next.inclusions}
    if(key==='role'){
      if(value!=='Co-licensee') delete next.coSignature
      if(value==='None') for(const k of ['partner','contact','residence','partnerId']) delete next[k]
    }
    set(next)
  }
  function field(spec,index){
    const k=spec.replace('?','')
    const special=['specialTotal','inclusions'].includes(k)
    const partner=['partner','contact','residence','partnerId'].includes(k)
    const co=k==='coSignature'
    if((special && a.package!=='E') || (partner && (!a.role || a.role==='None')) || (co && a.role!=='Co-licensee')) return null
    const required=special || partner || co || !spec.endsWith('?')
    const props={className:'form-control',required,value:a[k]||'',onChange:e=>update(k,e.target.value)}
    return <label key={k}>{labels[i][index]}{!required && ' (optional)'}
      {choices[k] ? <select {...props}><option value="">Choose…</option>{choices[k].map(v=><option key={v} value={k==='package'?v[0]:v}>{v}</option>)}</select>
      : ['works','occupants'].includes(k) ? <textarea {...props} maxLength={2000} rows={4}/>
      : <input {...props} type={types[k]||'text'} maxLength={2000} pattern={required?'.*\\S.*':undefined}
          min={k==='expiry'?a.start:special?'0.01':undefined} step={special?'0.01':undefined}/>}
    </label>
  }
  async function proceed(e){
    e.preventDefault()
    fail('')
    if(!last) return setStep(step+1)
    wait(true)
    try {setStatus(await request('submit',email,a))}
    catch(e){fail(e.message)}
    finally{wait(false)}
  }
  const lines=(from,end)=>d.slice(from,end).map((s,n)=><p key={n}>{s}</p>)
  return <main className="licence" ref={top}>
    <small>{d[2]}</small>
    <progress max={status.pages.length} value={step+1}/>
    <h2>{d[1]}</h2>
    <form key={i} onSubmit={proceed}>
      {i===0 && <>
        <p>{fees[3]}</p>
        {fields[0].slice(0,5).map(field)}
        <p>{fees[34]}</p><h4>{fees[35]}</h4>
        <table className="table"><tbody>{[36,38,40,42,44,46].map(n=><tr key={n}><td>{fees[n]}</td><td>{fees[n+1]}</td></tr>)}</tbody></table>
        <p>{fees[48]}</p><h4>{fees[49]}</h4>
        {fields[0].slice(5).map((s,n)=>field(s,n+5))}
        {lines(68,70)}
      </>}
      {(i===1 || i===2) && <>
        <p>Site {a.site} · Package {a.package} · {a.licensee}</p>
        <p>Use approved secure channels for attachments. Enter references only, never ID numbers. Enter N/A where inapplicable.</p>
        {i===1 && <>{lines(29,30)}<p>{people[37]}</p></>}
        {fields[i].map((s,n)=><React.Fragment key={s}>
          {i===2 && ({distance0:<h4>{site[27]}</h4>,plan:<p>{site[36]}</p>,facility0:<h4>{site[37]}</h4>,works:<>{lines(53,55)}</>,photo0:<>{lines(58,60)}</>})[s.replace('?','')]}
          {field(s,n)}
        </React.Fragment>)}
        {i===1 ? <>{lines(34,35)}<strong>{people[36]}</strong></> : <p>{site[87]}</p>}
      </>}
      {i>=3 && d.slice(3,-1).map((s,n)=>(i===3?n%2===0:n%2===1 && n<53)?<h5 key={n}>{s}</h5>:<p key={n}>{s}</p>)}
      <label className="confirm"><input required type="checkbox" checked={!!a['accept'+i]} onChange={e=>update('accept'+i,e.target.checked)}/> I have read and confirm Schedule {i+1} and the information provided.</label>
      <label>{i===2?'Owner':'Licensee / resident'} signature · Type full name
        <input className="form-control" required pattern=".*\S.*" maxLength={200} value={a['signature'+i]||''} onChange={e=>update('signature'+i,e.target.value)}/>
      </label>
      <p>Signatures are dated when submitted. Changes are saved only on final submission.</p>
      {error && <p role="alert" className="text-danger">{error}</p>}
      <div className="d-flex justify-content-between">
        <button type="button" disabled={!step||busy} onClick={()=>setStep(step-1)}>Back</button>
        <button disabled={busy}>{busy?'Saving…':last?'Submit & enter Member Centre':'Continue →'}</button>
      </div>
    </form>
  </main>
}
