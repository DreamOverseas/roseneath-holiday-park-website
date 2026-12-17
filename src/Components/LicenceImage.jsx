import React, {useRef,useState} from 'react'

// Resize locally, stripping camera metadata before upload. Leave room for the
// other six images and form answers within the server's JSON request limit.
async function prepare(file, plan) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>20000000)
    throw Error('Choose a JPG, PNG or WebP image up to 20 MB.')
  const source=await createImageBitmap(file)
  try {
    const canvas=document.createElement('canvas')
    const context=canvas.getContext('2d')
    const longest=Math.max(source.width,source.height)
    for(let size=Math.min(longest,plan?2400:1600);size>=1;size=Math.floor(size*.8)){
      canvas.width=Math.max(1,Math.round(source.width*size/longest))
      canvas.height=Math.max(1,Math.round(source.height*size/longest))
      context.fillStyle='white'
      context.fillRect(0,0,canvas.width,canvas.height)
      context.drawImage(source,0,0,canvas.width,canvas.height)
      for(const quality of [.87,.72,.58]){
        const data=canvas.toDataURL('image/jpeg',quality)
        if(data.startsWith('data:image/jpeg;base64,') && data.length<=(plan?230000:98000)) return data
      }
    }
    throw Error('Unable to resize this image.')
  } finally {source.close()}
}

export default function LicenceImage({name,label,value,update}) {
  const sequence=useRef(0)
  const [reading,setReading]=useState(false)
  const [error,setError]=useState('')
  async function choose(event){
    const file=event.target.files?.[0]
    if(!file) return
    const id=++sequence.current
    event.target.value=''
    setError('')
    setReading(true)
    update(name,'')
    try {
      const result=await prepare(file,name==='plan')
      if(id===sequence.current && event.target.isConnected) update(name,result)
    } catch(e) {
      if(id===sequence.current) setError(e.name==='Error'?e.message:'Cannot read this image. Please try another JPG or PNG.')
    } finally {
      if(id===sequence.current) setReading(false)
    }
  }
  return <div className="licence-image">
    {value && <img src={value} alt={label+' preview'}/>}
    <label>{value?'Replace image':label}
      <input type="file" aria-label={label} accept="image/jpeg,image/png,image/webp"
        required={!value} onChange={choose} className="form-control"/>
    </label>
    {reading && <small role="status">Preparing image…</small>}
    {error && <small role="alert" className="text-danger">{error}</small>}
    {value && <button type="button" onClick={()=>update(name,'')}>Remove</button>}
  </div>
}
