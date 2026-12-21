import LicenceImage from './LicenceImage'
import options from '../../backend/strapi/src/api/rhp-licence/options.json'
import Cookies from 'js-cookie'
import React, {useState, useEffect, useRef} from 'react'
import docs from '../../backend/strapi/src/api/rhp-licence/schedules.json'

import '../Css/Licence.css'

const range = count => Array.from({length:count}, (_,n)=>n)
const packages = [10,15,20,25,30].map(n=>docs[0].slice(n,n+4))
const types = {email:'email', start:'date', expiry:'date', due:'date', specialTotal:'number'}

function SheetTable({headers,rows,wide=false}) {
  return <div className="sheet-scroll" tabIndex={wide?0:undefined}>
    {wide && <small className="sheet-hint">Scroll sideways to see all columns →</small>}
    <table className={wide?'sheet wide':'sheet'}>
      <thead><tr>{headers.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows.map((row,n)=><tr key={n}>{row.map((cell,j)=>
        <td key={j}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>
}

export function Schedule({i,a,update}) {
  const d=docs[i]
  const selected=packages.find(row=>row[0][0]===a.package)
  const special=a.package==='E'
  function choice(k,label,items,required=false) {
    return <select key={k} className="form-control" aria-label={label} value={a[k]||''}
      required={required} onChange={e=>update(k,e.target.value)}>
      <option value="">Choose…</option>
      {items.map(item=><option key={item}>{item}</option>)}
    </select>
  }
  function upload(name,label) {
    return <LicenceImage name={name} label={label} value={a[name]} update={update}/>
  }
  const today=new Intl.DateTimeFormat('en-AU',{timeZone:'Australia/Melbourne'}).format(new Date())
  const text=(start,end)=>d.slice(start,end).map((line,n)=><p key={n}>{line}</p>)
  const idNotice=<span>No entry needed here. Email the ID type and secure attachment reference to{' '}
    <a className="text-break" href="mailto:accounts@roseneathholidaypark.au">accounts@roseneathholidaypark.au</a>.
  </span>
  const optional=<small className="sheet-optional">Optional</small>
  const heading=(n,allOptional=false)=><h3>{d[n]} {allOptional && optional}</h3>
  const office=<span className="office">Management use only</span>

  function input(k,label,required=false) {
    const type=types[k]||'text'
    return <input key={k} type={type} aria-label={label} placeholder={k==='inclusions'?'e.g. 5 extra nights by agreement':type==='text'?label:undefined}
      className="form-control" value={a[k]||''} required={required}
      pattern={required && type==='text'?'.*\\S.*':undefined} maxLength={2000}
      min={k==='expiry'?a.start:k==='specialTotal'?'0.01':undefined}
      step={type==='number'?'0.01':undefined} onChange={e=>update(k,e.target.value)}/>
  }
  function pair(...items) {return <div className="sheet-pair">{items.map((v,n)=><div key={n}>{v}</div>)}</div>}
  function details(start,values) {
    return <SheetTable headers={d.slice(start,start+2)} rows={values.map((v,n)=>{
      const label=d[start+2+n*2]
      const isOptional=typeof v==='string' ? !['name','phone','email'].includes(v) :
        (i===0 && n<2) || (i===1 && (start===3 && n>=7 || start===38 && n===1)) || (i===2 && start===3)
      return [isOptional?<>{label} {optional}</>:label,typeof v==='string'?input(v,label):v]
    })}/>
  }
  function register(start,count,prefix) {
    const headers=d.slice(start,start+3)
    return <SheetTable wide headers={headers} rows={range(count).map(n=>
      headers.map((label,j)=>{
        const key=prefix+n+'_'+j
        const title=label+' '+(n+1)
        if(prefix==='work' && j===1) return <div>
          {choice(key,title,options.permits)}
          {a[key]==='Approved' && input('permit'+n,'Permit reference '+(n+1),false)}
        </div>
        return input(key,title,false)
      }))}/>
  }
  const signature=input('signature'+i,i===2?'Owner signature':i===1?'Principal licensee signature':'Licensee signature')
  const confirmation=<label className="confirm">
    <input type="checkbox" checked={!!a['accept'+i]} onChange={e=>update('accept'+i,e.target.checked)}/>
    {' '}I have read and confirm Schedule {i+1} and the information provided.
  </label>
  return <>
    <div className="sheet-company">{d[0]}</div>
    <h2>{d[1]}</h2>
    <p>{d[2]}</p>
    <p>All items on this schedule are optional. Edit Person 1 details on the contact page.</p>
    {i===0 && <>
      <p>{d[3]}</p>
      <SheetTable wide headers={d.slice(4,9)} rows={packages.map(([name,nights,included,total])=>{
        const id=name[0]
        return [<input id={'pkg-'+id} type="radio" name="package" value={id} aria-label={name}
          checked={a.package===id} onChange={()=>update('package',id)}/>,
          <label className="package-name" htmlFor={'pkg-'+id}>{name}</label>,
          nights,included,id==='E' && special?<div className="sheet-price">$ {input('specialTotal','Agreed total')}</div>:total]
      })}/>
      <p>{d[34]}</p>{heading(35)}
      <SheetTable headers={d.slice(36,38)} rows={range(5).map(n=>d.slice(38+2*n,40+2*n))}/>
      <p>{d[48]}</p>{heading(49)}
      {details(50,[
        pair(input('site','Site number'),input('licensee','Licensee')),
        pair(input('start','Licence commencement'),input('expiry','Expiry')),
        <output>{selected?selected[0]+' / '+(special?'$'+(a.specialTotal||'______'):selected[3]):'—'}</output>,
        'inclusions','due','instalments','finance','utilities'
      ])}
      {text(68,70)}
    </>}
    {i===1 && <>
      {details(3,[
        <output>{a.site} / {selected?.[0]}</output>,
        ...['name','phone','email'].map(key=><output key={key}>{a[key]}</output>),'address','emergency',idNotice,
        ...['partner','contact','residence'].map((k,n)=>input(k,d[19+n*2],false)),
        idNotice,
        <select className="form-control" aria-label={d[27]} value={a.role||''} onChange={e=>update('role',e.target.value)}>
          <option value="">Choose…</option><option value="None">N/A</option><option>Occupant</option><option>Co-licensee</option>
        </select>
      ])}
      <p>{d[29]}</p>{heading(30,true)}
      {register(31,5,'occupant')}
      <p>{d[34]}</p>{heading(35)}{text(36,38)}
      {details(38,[
        pair(signature,'Date: '+today),
        pair(input('coSignature','Co-licensee signature',false),a.coSignature?'Date: '+today:'N/A'),
        ...Array(4).fill(office)
      ])}
    </>}
    {i===2 && <>
      {details(3,[
        pair('Site '+a.site,input('owner','Owner'),'Date: '+today),
        'asset','model','serial','plate','certificate','ownership','mobility','removal','size','beds'
      ])}
      {heading(27)}
      <SheetTable wide headers={[d[28],d[29],d[30]+' (Optional)']} rows={d.slice(31,36).map((name,n)=>[
        name,input('distance'+n,name+' — '+d[29]),input('note'+n,name+' — '+d[30])
      ])}/>
      <p>{d[36]}</p><p>Upload JPG, PNG or WebP images up to 20 MB each. Check that measurements remain legible in the preview.</p>{upload('plan','Dimensioned plan')}
      {heading(37,true)}
      <SheetTable wide headers={d.slice(38,41)} rows={d.slice(41,53).map((name,n)=>[
        name,choice('facility'+n,name+' — '+d[39],options.facilities),
        <textarea className="form-control" aria-label={name+' — '+d[40]} rows={3}
          maxLength={2000} placeholder={'e.g. '+options.examples[n]}
          value={a['evidence'+n]||''} onChange={e=>update('evidence'+n,e.target.value)}/>
      ])}/>
      <p>{d[53]}</p>{heading(54,true)}
      <p>Leave this register blank if there are no works to report.</p>{register(55,4,'work')}
      {heading(58)}<p>{d[59]}</p>
      <SheetTable headers={[d[60],'Photo upload']} rows={d.slice(62,68).map((name,n)=>[
        name,upload('photo'+n,name+' photo')
      ])}/>
      {heading(68)}{details(69,Array(8).fill(office))}
      <p>{d[87]}</p>
    </>}
    {i>=3 && d.slice(3,-1).map((s,n)=>(i===3?n%2===0:n%2===1 && n<53)?<h3 key={n}>{s}</h3>:<p key={n}>{s}</p>)}
    {confirmation}
    {i!==1 && <div className="sheet-sign">
      {pair(<label>{i===2?'Owner':'Licensee'} signature: {signature}</label>,'Date: '+today)}
      {(i===0 || i===2) && pair(<span>Management signature: <strong>John Du</strong> <small>(prefilled)</small></span>,'Date: '+today)}
    </div>}
    <p>Signatures are dated when submitted. Changing pages saves a draft. Only the final submission completes registration.</p>
  </>
}

async function request(action,email,answers,page,revision,confirmContact) {
  const res = await fetch(import.meta.env.VITE_CMS_ENDPOINT+'/api/rhp-licence/'+action,{
    method:'POST', headers:{'Content-Type':'application/json',Authorization:'Bearer '+Cookies.get('licenceSession')},
    body:JSON.stringify({email,answers,page,revision,confirmContact})
  })
  if (res.status===409) throw Error('A newer draft exists. Copy any unsaved changes before refreshing.')
  if (res.status===413) throw Error('The submission is too large. Please reduce image sizes and try again.')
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
  const [editing,setEditing]=useState(false)
  const [resumeStep,setResumeStep]=useState(1)
  const [a,set]=useState({})
  const revision=useRef()
  const [notice,notify]=useState('')
  const [dirty,markDirty]=useState(false)
  const showTime=value=>new Date(value).toLocaleTimeString('en-AU',{hour:'2-digit',minute:'2-digit'})
  const [error,fail]=useState('')
  const [busy,wait]=useState(false)
  const [retry,reload]=useState(0)
  const top=useRef(null)
  useEffect(()=>{
    let active=true
    fail('')
    request('status',email).then(s=>{
      if(!active) return
      revision.current=s.revision
      const values=s.draft?.contactReviewedAt ? s.draft.answers : {...s.answers,...s.draft?.answers}
      set(values)
      setEditing(!s.complete)
      if(s.draft){
        setResumeStep(Math.max(1,s.pages.indexOf(s.draft.page)+1))
        if(s.complete && values.name?.trim() && values.phone?.trim() && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(values.email))
          setStep(Math.max(0,s.pages.indexOf(s.draft.page)+1))
        notify('Draft restored · '+new Date(s.draft.savedAt).toLocaleString('en-AU'))
      }
      setStatus(s)
    }).catch(e=>active && fail(e.message))
    return ()=>{active=false}
  },[email,retry])
  useEffect(()=>{if(status?.pages) top.current?.scrollIntoView({block:'start'})},[step,status?.pages,editing])
  if(status && !editing) return <>
    {status.pages && <section className="registration-card">
      <div>
        <h2>2027 registration</h2>
        <p className="mb-0">{status.draft
          ? 'Draft saved · '+new Date(status.draft.savedAt).toLocaleString('en-AU')
          : 'Registration submitted. You can review or update your details.'}</p>
      </div>
      <button type="button" className="btn btn-success btn-lg px-4 py-3 fw-bold" onClick={()=>setEditing(true)}>
        {status.draft?'Resume registration':'Edit registration'} →
      </button>
    </section>}
    {children}
  </>
  if(!status?.pages) return <div className="licence">{error || 'Checking registration…'} {error && <button onClick={()=>reload(retry+1)}>Retry</button>}</div>
  const pages=[-1,...status.pages]
  const i=pages[step], last=step===pages.length-1
  const update=(key,value)=>{
    markDirty(true)
    set(previous=>{
    const next={...previous,[key]:value}
    if(key==='package' && value!=='E') delete next.specialTotal
    if(/^work[0-3]_1$/.test(key) && value!=='Approved') delete next['permit'+key[4]]
    return next
    })
  }
  async function save(target,submit=false,confirm=false){
    if(busy) return
    if(top.current.querySelector('.licence-image [role="status"]')){
      fail('Please wait until your image preview is ready.')
      return
    }
    fail('')
    wait(true)
    try {
      const result=await request(submit?'submit':'draft',email,a,pages[target],revision.current,confirm)
      revision.current=result.revision
      if(submit){
        setStatus({...status,complete:true,draft:null})
        setStep(0)
        setResumeStep(1)
        markDirty(false)
        notify('Registration saved')
        setEditing(false)
        window.scrollTo(0,0)
        return
      }
      setStatus({...status,complete:status.complete || confirm,draft:true})
      markDirty(false)
      notify((target===step?'Draft saved':'Draft saved automatically')+' · '+showTime(result.savedAt))
      setStep(target)
      if(target===0 && step>0) setResumeStep(step)
    } catch(e){
      fail((submit?'Submission failed. ':'Draft not saved. ')+e.message)
    } finally{wait(false)}
  }
  return <main className="licence" ref={top}>
    <progress aria-label="Registration progress" max={pages.length} value={step+1}/>
    <form key={i} noValidate={i!==-1} onSubmit={e=>{
      e.preventDefault()
      const finish=last || e.nativeEvent.submitter?.value==='finish'
      save(finish?step:step===0?resumeStep:step+1,finish,i===-1)
    }}>
      <fieldset disabled={busy}>
        {i===-1 ? <>
          <h2>Confirm your contact details</h2>
          <p>Check the details for Person 1. Only these three fields are required. Changes apply to this registration.</p>
          {['name','phone','email'].map(key=><label key={key}>
            {{name:'Full name',phone:'Phone',email:'Email'}[key]} *
            <input className="form-control" required maxLength={2000}
              type={{name:'text',phone:'tel',email:'email'}[key]}
              pattern={key==='email'?'.+@.+[.].+':'.*\\S.*'}
              value={a[key]||''} onChange={e=>update(key,e.target.value)}/>
          </label>)}
        </> : <Schedule i={i} a={a} update={update}/>}
      </fieldset>
      <div className="draft-bar">
        {error && !busy ? <span role="alert" className="text-danger">{error}</span> :
          <span role="status">{busy?'Saving…':dirty?'Unsaved changes':notice || 'Your draft saves when you change pages.'}</span>}
        <button className="draft-save" type="button" disabled={busy} onClick={()=>save(step)}>Save draft</button>
      </div>
      <div className="d-flex flex-wrap gap-2 justify-content-between">
        {step>1 && <button type="button" disabled={busy} onClick={()=>save(0)}>Contact details</button>}
        {step>0 && <button type="button" disabled={busy} onClick={()=>save(step-1)}>Back</button>}
        {!last && <button type="submit" disabled={busy}>{step?'Continue / skip page →':resumeStep>1?'Confirm & resume schedules':'Confirm & continue to schedules'}</button>}
        <button type="submit" value="finish" disabled={busy}>{step?'Save & enter Member Centre':'Confirm & enter Member Centre'}</button>
      </div>
    </form>
  </main>
}
