import Cookies from 'js-cookie'
import React, {useState, useEffect, useRef} from 'react'
import docs from '../../backend/strapi/src/api/rhp-licence/schedules.json'
import fields from '../../backend/strapi/src/api/rhp-licence/fields.json'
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
  const partner=!!a.role && a.role!=='None'
  const today=new Intl.DateTimeFormat('en-AU',{timeZone:'Australia/Melbourne'}).format(new Date())
  const text=(start,end)=>d.slice(start,end).map((line,n)=><p key={n}>{line}</p>)
  const heading=n=><h3>{d[n]}</h3>
  const office=<span className="office">Management use only</span>

  function input(k,label,required=fields[i].includes(k),disabled=false) {
    const type=types[k]||'text'
    return <input key={k} type={type} aria-label={label} placeholder={type==='text'?label:undefined}
      className="form-control" value={a[k]||''} required={required} disabled={disabled}
      pattern={required && type==='text'?'.*\\S.*':undefined} maxLength={2000}
      min={k==='expiry'?a.start:k==='specialTotal'?'0.01':undefined}
      step={type==='number'?'0.01':undefined} onChange={e=>update(k,e.target.value)}/>
  }
  function pair(...items) {return <div className="sheet-pair">{items.map((v,n)=><div key={n}>{v}</div>)}</div>}
  function details(start,values) {
    return <SheetTable headers={d.slice(start,start+2)} rows={values.map((v,n)=>{
      const label=d[start+2+n*2]
      return [label,typeof v==='string'?input(v,label):v]
    })}/>
  }
  function register(start,count,prefix) {
    const headers=d.slice(start,start+3)
    return <SheetTable wide headers={headers} rows={range(count).map(n=>
      headers.map((label,j)=>input(prefix+n+'_'+j,label+' '+(n+1),false)))}/>
  }
  const signature=input('signature'+i,i===2?'Owner signature':i===1?'Principal licensee signature':'Licensee signature',true)
  const confirmation=<label className="confirm">
    <input required type="checkbox" checked={!!a['accept'+i]} onChange={e=>update('accept'+i,e.target.checked)}/>
    {' '}I have read and confirm Schedule {i+1} and the information provided.
  </label>
  return <>
    <div className="sheet-company">{d[0]}</div>
    <h2>{d[1]}</h2>
    <p>{d[2]}</p>
    {i===0 && <>
      <p>{d[3]}</p>
      <SheetTable wide headers={d.slice(4,9)} rows={packages.map(([name,nights,included,total])=>{
        const id=name[0]
        return [<input id={'pkg-'+id} type="radio" required name="package" value={id} aria-label={name}
          checked={a.package===id} onChange={()=>update('package',id)}/>,
          <label className="package-name" htmlFor={'pkg-'+id}>{name}</label>,
          nights,included,id==='E' && special?<div className="sheet-price">$ {input('specialTotal','Agreed total',true)}</div>:total]
      })}/>
      <p>{d[34]}</p>{heading(35)}
      <SheetTable headers={d.slice(36,38)} rows={range(5).map(n=>d.slice(38+2*n,40+2*n))}/>
      <p>{d[48]}</p>{heading(49)}
      {details(50,[
        pair(input('site','Site number'),input('licensee','Licensee')),
        pair(input('start','Licence commencement'),input('expiry','Expiry')),
        <output>{selected?selected[0]+' / '+(special?'$'+(a.specialTotal||'______'):selected[3]):'—'}</output>,
        input('inclusions',d[58],special,!special),'due','instalments','finance','utilities'
      ])}
      {text(68,70)}
    </>}
    {i===1 && <>
      {details(3,[
        <output>{a.site} / {selected?.[0]}</output>,
        'name','phone','email','address','emergency','identity',
        ...['partner','contact','residence','partnerId'].map((k,n)=>input(k,d[19+n*2],partner,a.role==='None')),
        <select className="form-control" aria-label={d[27]} required value={a.role||''} onChange={e=>update('role',e.target.value)}>
          <option value="">Choose…</option><option value="None">N/A</option><option>Occupant</option><option>Co-licensee</option>
        </select>
      ])}
      <p>{d[29]}</p>{heading(30)}
      {register(31,5,'occupant')}
      <p>{d[34]}</p>{heading(35)}{text(36,38)}
      {details(38,[
        pair(signature,'Date: '+today),
        pair(input('coSignature','Co-licensee signature',a.role==='Co-licensee',a.role!=='Co-licensee'),a.role==='Co-licensee'?'Date: '+today:'N/A'),
        ...Array(4).fill(office)
      ])}
    </>}
    {i===2 && <>
      {details(3,[
        pair('Site '+a.site,input('owner','Owner'),'Date: '+today),
        'asset','model','serial','plate','certificate','ownership','mobility','removal','size','beds'
      ])}
      {heading(27)}
      <SheetTable wide headers={d.slice(28,31)} rows={d.slice(31,36).map((name,n)=>[
        name,input('distance'+n,name+' — '+d[29]),input('note'+n,name+' — '+d[30])
      ])}/>
      <p>{d[36]}</p>{input('plan','Dimensioned plan reference')}
      {heading(37)}
      <SheetTable wide headers={d.slice(38,41)} rows={d.slice(41,53).map((name,n)=>[
        name,input('facility'+n,name+' — '+d[39]),input('evidence'+n,name+' — '+d[40])
      ])}/>
      <p>{d[53]}</p>{heading(54)}
      {register(55,4,'work')}
      {heading(58)}<p>{d[59]}</p>
      <SheetTable headers={d.slice(60,62)} rows={d.slice(62,68).map((name,n)=>[
        name,input('photo'+n,name+' — '+d[61])
      ])}/>
      {heading(68)}{details(69,Array(8).fill(office))}
      <p>{d[87]}</p>
    </>}
    {i>=3 && d.slice(3,-1).map((s,n)=>(i===3?n%2===0:n%2===1 && n<53)?<h3 key={n}>{s}</h3>:<p key={n}>{s}</p>)}
    {confirmation}
    {i!==1 && <div className="sheet-sign">
      {pair(<label>{i===2?'Owner':'Licensee'} signature: {signature}</label>,'Date: '+today)}
      {(i===0 || i===2) && pair('Management signature: _______________','Date: __________')}
    </div>}
    <p>Signatures are dated when submitted. Changes are saved only on final submission.</p>
  </>
}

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
  const i=status.pages[step], last=step===status.pages.length-1
  const update=(key,value)=>{
    const next={...a,[key]:value}
    if(key==='package' && value!=='E'){delete next.specialTotal;delete next.inclusions}
    if(key==='role'){
      if(value!=='Co-licensee') delete next.coSignature
      if(value==='None') for(const k of ['partner','contact','residence','partnerId']) delete next[k]
    }
    set(next)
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
  return <main className="licence" ref={top}>
    <progress aria-label="Registration progress" max={status.pages.length} value={step+1}/>
    <form key={i} onSubmit={proceed}>
      <Schedule i={i} a={a} update={update}/>
      {error && <p role="alert" className="text-danger">{error}</p>}
      <div className="d-flex justify-content-between">
        <button type="button" disabled={!step||busy} onClick={()=>setStep(step-1)}>Back</button>
        <button disabled={busy}>{busy?'Saving…':last?'Submit & enter Member Centre':'Continue →'}</button>
      </div>
    </form>
  </main>
}
