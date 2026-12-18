import {randomBytes} from 'node:crypto'
import assert from 'node:assert/strict'

export const base='http://127.0.0.1:8181'
const auth='http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1'
const project=auth+'/projects/demo-dcds/accounts'
async function send(url, body, admin=false) {
  const res=await fetch(url, {method:'POST',headers:{'content-type':'application/json',...(admin?{authorization:'Bearer owner'}:{})},body:JSON.stringify(body)})
  const result=await res.json()
  if(!res.ok) throw new Error(`${res.status} ${result.error?.message}`)
  return result
}
export async function users() {
  const tokens={base}
  for(const [role,uid,name] of [['admin','admin','admin'],['member','lan','lan'],['partner','doi-tac','mai'],['other','khoi','khoi'],['moderator','van-hoa','demo-van-hoa'],['unverified','pending','pending']]) {
    const email=name+'@example.test', localId='demo-'+uid
    const password=randomBytes(24).toString('hex')
    const body={email,localId,password,emailVerified:role!=='unverified'}
    const exists=await send(project+':lookup',{localId:[localId]},true)
    await send(project+(exists.users?.length?':update':''),body,true)
    const login=await send(auth+'/accounts:signInWithPassword?key=demo-only',{email,password,returnSecureToken:true})
    assert.equal(login.localId,localId)
    tokens[role]=login.idToken
  }
  return tokens
}
