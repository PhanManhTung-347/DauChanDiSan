import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { users } from './auth.mjs'
import { flows } from './flows.mjs'

const mode = process.argv[2] || 'full'
const stateFile = process.argv[3] || './docker/tests/.state.json'

if (mode === 'full') {
  const tokens = await users()
  // Also assert unverified account is rejected with 401
  const unv = await fetch(tokens.base + '/api/tai-khoan/toi', {
    headers: { authorization: 'Bearer ' + tokens.unverified },
  })
  assert.equal(unv.status, 401, 'Unverified Firebase user must be rejected with 401')

  const proof = await flows(tokens)
  assert.ok(proof.chatId, 'Expected persisted chatId')
  assert.ok(proof.mediaPath, 'Expected persisted mediaPath')
  writeFileSync(stateFile, JSON.stringify(proof, null, 2))
  console.log(`PASSED ${proof.passed.length} flows:`, proof.passed.join(', '))
  console.log(`Persistence proof saved: chatId=${proof.chatId}, mediaPath=${proof.mediaPath}`)
} else if (mode === 'verify-persistence') {
  const proof = JSON.parse(readFileSync(stateFile, 'utf8'))
  const tokens = await users()

  const chatRes = await fetch(`${tokens.base}/api/ai/hoi-thoai/${proof.chatId}`, {
    headers: { authorization: 'Bearer ' + tokens.member },
  })
  assert.equal(chatRes.status, 200, 'Persisted AI conversation must survive container recreation')
  const chatBody = await chatRes.json()
  assert.ok(Array.isArray(chatBody.tinNhan) && chatBody.tinNhan.length >= 2, 'Expected persisted messages in chat')

  const mediaRes = await fetch(`${tokens.base}/api/media?path=${encodeURIComponent(proof.mediaPath)}`, {
    headers: { authorization: 'Bearer ' + tokens.member },
  })
  assert.equal(mediaRes.status, 200, 'Persisted uploaded media must survive container recreation')
  const buf = Buffer.from(await mediaRes.arrayBuffer())
  assert.equal(buf[0], 0x89)
  assert.equal(buf[1], 0x50)

  const mediaOther = await fetch(`${tokens.base}/api/media?path=${encodeURIComponent(proof.mediaPath)}`, {
    headers: { authorization: 'Bearer ' + tokens.other },
  })
  assert.equal(mediaOther.status, 404, 'Persisted private media must remain private after restart')

  console.log(`PERSISTENCE VERIFIED: chatId=${proof.chatId} (${chatBody.tinNhan.length} msgs), mediaPath=${proof.mediaPath} (${buf.length} bytes), private isolation OK`)
} else {
  throw new Error('Unknown mode: ' + mode)
}
