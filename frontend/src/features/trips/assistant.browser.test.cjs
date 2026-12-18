// Isolated browser verification for AssistantPage + FloatingAssistant using mocked API routes.
// Run: NODE_PATH="$env:TEMP\opencode\dcds-browser\node_modules" node --test src/features/trips/assistant.browser.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { existsSync } = require('node:fs')
const { resolve } = require('node:path')
let chromium
try { chromium = require('playwright-core').chromium } catch { /* Optional browser suite. */ }

const frontendRoot = resolve(__dirname, '../../..')
const viteEntry = resolve(frontendRoot, 'node_modules/vite/dist/node/index.js')
const reactPluginEntry = resolve(frontendRoot, 'node_modules/@vitejs/plugin-react/dist/index.js')
const browserPath = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find(existsSync)

const harnessHtml = `<!doctype html><html lang="vi"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Assistant Test</title></head><body><div id="root"></div><script type="module" src="/src/features/trips/assistantHarness.tsx"></script></body></html>`

async function startServer() {
  const { createServer } = await import('file://' + viteEntry.replace(/\\/g, '/'))
  const { default: react } = await import('file://' + reactPluginEntry.replace(/\\/g, '/'))
  const server = await createServer({
    root: frontendRoot,
    configFile: false,
    logLevel: 'error',
    envFile: false,
    cacheDir: 'node_modules/.vite-assistant-test',
    plugins: [
      react(),
      {
        name: 'assistant-test-html',
        configureServer(srv) {
          srv.middlewares.use((req, res, next) => {
            if (!req.url || req.url.startsWith('/src/') || req.url.startsWith('/@') || req.url.startsWith('/node_modules/') || req.url.startsWith('/images/') || req.url.startsWith('/api/')) {
              return next()
            }
            srv.transformIndexHtml(req.url, harnessHtml).then(html => {
              res.statusCode = 200
              res.setHeader('Content-Type', 'text/html; charset=utf-8')
              res.end(html)
            }).catch(next)
          })
        },
      },
    ],
    server: { host: '127.0.0.1', port: 0, strictPort: false },
  })
  await server.listen()
  const address = server.httpServer.address()
  return { server, baseUrl: `http://127.0.0.1:${address.port}` }
}

function makeRichReply(id, extras = {}) {
  return {
    tinNhanAiId: id,
    traLoi: [
      'Huế · 2 ngày · 2 người',
      'Ngày 1 · 20/12/2026',
      '08:30 · Tham quan Đại Nội Huế · 400.000 đ',
      '12:00 · Ăn trưa Quán Cơm Hến · 120.000 đ',
      'Ngày 2 · 21/12/2026',
      '09:00 · Chùa Thiên Mụ · Chưa có giá',
      'Lưu ý: Một số khoản chưa có giá.',
    ].join('\n'),
    nguon: [{ loai: 'DI_SAN', id: 1, tieuDe: 'Đại Nội Huế', url: '/di-san/dai-noi-hue' }],
    diem: [
      { ngay: 1, thuTu: 1, diSanId: 1, gio: '08:30:00', ghiChu: 'Tham quan Đại Nội Huế' },
      { ngay: 2, thuTu: 1, diSanId: 2, gio: '09:00:00', ghiChu: 'Chùa Thiên Mụ' },
    ],
    ngayKhoiHanh: '2026-12-20',
    soNgay: 2,
    boSung: {
      cards: [
        {
          kind: 'place', id: 1, name: 'Đại Nội Huế', image: '/images/di-san/ngo-mon.webp',
          url: '/di-san/dai-noi-hue', description: 'Hoàng thành triều Nguyễn tại cố đô Huế.',
          price: 200000, distanceKm: 1.25,
        },
        {
          kind: 'service', id: 7, name: 'Quán Cơm Hến', image: '/images/di-san/cau-chua.webp',
          url: '/luu-tru-an-uong/quan-com-hen', description: 'Đặc sản xứ Huế giá bình dân.',
          price: 60000,
        },
      ],
      costs: {
        tickets: 400000, activities: 0, food: 120000, lodging: 900000, transport: null,
        total: 1420000, unknown: true, budget: 1200000,
      },
      warnings: ['Một số khoản chưa có giá.'],
      suggestions: ['Đổi khách sạn rẻ hơn', 'Nếu đi 4 người thì sao?'],
      feedback: null,
      ...extras,
    },
  }
}

test('two assistant surfaces sync history, handle retries, conflicts, personalization, GPS, and mobile layouts', { skip: !chromium || !browserPath }, async () => {
  const { server, baseUrl } = await startServer()
  const browser = await chromium.launch({ executablePath: browserPath, headless: true })
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, permissions: ['clipboard-read', 'clipboard-write'] })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', err => errors.push(err.message))
    page.on('console', msg => {
      if (msg.type() === 'error' && !/^Failed to load resource: the server responded with a status of (409|503)/.test(msg.text())) {
        errors.push(msg.text())
      }
    })

    await page.addInitScript(() => {
      window.__geoDeny = false
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: {
          getCurrentPosition(success, fail) {
            window.__geoCalls = (window.__geoCalls || 0) + 1
            if (window.__geoDeny) fail(new Error('denied'))
            else success({ coords: { latitude: 16.4637, longitude: 107.5909 } })
          },
        },
      })
    })

    const apiLog = { posts: [], feedbacks: [], trips: [], nextPostStatus: 200 }
    const chatsByUser = {
      101: [
        { hoiThoaiId: 10, nguoiDungId: 101, tieuDe: 'Hội thoại cũ Huế', taoLucUtc: '2026-12-10T08:00:00Z', daLuuTru: false },
      ],
      102: [
        { hoiThoaiId: 20, nguoiDungId: 102, tieuDe: 'Hội thoại riêng 102', taoLucUtc: '2026-12-12T08:00:00Z', daLuuTru: false },
      ],
    }
    const messagesByChat = {
      10: [
        { tinNhanAiId: 101, vai: 'USER', noiDung: 'Lịch trình cũ', taoLucUtc: '2026-12-10T08:00:00Z', nguon: [] },
        {
          tinNhanAiId: 102, vai: 'ASSISTANT',
          noiDung: 'Ngày 1\n08:30 · Đại Nội Huế · 200.000 đ',
          taoLucUtc: '2026-12-10T08:00:02Z',
          nguon: [{ tieuDeKhiTrich: 'Đại Nội Huế', urlKhiTrich: '/di-san/dai-noi-hue' }],
        },
      ],
      20: [],
    }
    let nextChatId = 30
    let nextMsgId = 200
    let currentUserId = 101

    await page.route('**/api/**', async route => {
      const url = new URL(route.request().url())
      const method = route.request().method()
      const path = url.pathname

      if (path === '/api/ai/trang-thai' && method === 'GET') {
        return route.fulfill({ json: { daCauHinh: true, cheDo: 'PYTHON' } })
      }
      if (path === '/api/ai/hoi-thoai' && method === 'GET') {
        return route.fulfill({ json: chatsByUser[currentUserId] ?? [] })
      }
      if (path === '/api/ai/hoi-thoai' && method === 'POST') {
        const body = route.request().postDataJSON()
        const id = ++nextChatId
        const row = { hoiThoaiId: id, nguoiDungId: currentUserId, tieuDe: body.tieuDe, taoLucUtc: '2026-12-18T10:00:00Z', daLuuTru: false }
        chatsByUser[currentUserId] = [row, ...(chatsByUser[currentUserId] ?? [])]
        messagesByChat[id] = []
        return route.fulfill({ status: 201, json: row })
      }
      const detailMatch = path.match(/^\/api\/ai\/hoi-thoai\/(\d+)$/)
      if (detailMatch && method === 'GET') {
        const id = Number(detailMatch[1])
        const row = (chatsByUser[currentUserId] ?? []).find(c => c.hoiThoaiId === id)
        if (!row) return route.fulfill({ status: 404, json: { detail: 'Không tìm thấy hội thoại.' } })
        return route.fulfill({ json: { hoiThoai: row, tinNhan: messagesByChat[id] ?? [] } })
      }
      const askMatch = path.match(/^\/api\/ai\/hoi-thoai\/(\d+)\/tin-nhan$/)
      if (askMatch && method === 'POST') {
        const id = Number(askMatch[1])
        const body = route.request().postDataJSON()
        apiLog.posts.push({ chatId: id, body })
        if (apiLog.nextPostStatus === 503) {
          apiLog.nextPostStatus = 200
          return route.fulfill({ status: 503, json: { detail: 'Dịch vụ tạm bận.' } })
        }
        if (apiLog.nextPostStatus === 409) {
          apiLog.nextPostStatus = 200
          const tabUserId = ++nextMsgId
          const tabReplyId = ++nextMsgId
          messagesByChat[id] = [
            ...(messagesByChat[id] ?? []),
            { tinNhanAiId: tabUserId, vai: 'USER', noiDung: 'Tin từ tab khác', nguon: [] },
            { tinNhanAiId: tabReplyId, vai: 'ASSISTANT', noiDung: 'Phản hồi từ tab khác', nguon: [] },
          ]
          return route.fulfill({ status: 409, json: { detail: 'Hội thoại vừa thay đổi. Hãy tải lại trước khi gửi.' } })
        }
        const userId = ++nextMsgId
        const assistantId = ++nextMsgId
        const reply = makeRichReply(assistantId)
        messagesByChat[id] = [
          ...(messagesByChat[id] ?? []),
          { tinNhanAiId: userId, vai: 'USER', noiDung: body.cauHoi, nguon: [] },
          {
            tinNhanAiId: assistantId, vai: 'ASSISTANT', noiDung: reply.traLoi,
            deXuatHanhTrinhJson: JSON.stringify({ diem: reply.diem, ngayKhoiHanh: reply.ngayKhoiHanh, soNgay: reply.soNgay }),
            nguon: [{ tieuDeKhiTrich: 'Đại Nội Huế', urlKhiTrich: '/di-san/dai-noi-hue' }],
            boSung: reply.boSung,
          },
        ]
        return route.fulfill({ json: reply })
      }
      const fbMatch = path.match(/^\/api\/ai\/tin-nhan\/(\d+)\/phan-hoi$/)
      if (fbMatch && method === 'PUT') {
        const body = route.request().postDataJSON()
        apiLog.feedbacks.push({ id: Number(fbMatch[1]), body })
        return route.fulfill({ status: 204 })
      }
      if (path === '/api/hanh-trinh' && method === 'POST') {
        const body = route.request().postDataJSON()
        apiLog.trips.push(body)
        return route.fulfill({ status: 201, json: { hanhTrinhId: 901 } })
      }
      return route.fulfill({ status: 404, json: { detail: 'Unexpected route: ' + path } })
    })

    // 1. Guest help retained on public homepage without AI API calls
    await page.goto(baseUrl + '/?u=guest')
    await page.getByRole('button', { name: 'Trợ lý di sản' }).click()
    await page.getByRole('button', { name: 'Check-in ở đâu?' }).click()
    await page.getByRole('link', { name: 'Mở Check-in' }).waitFor()
    assert.equal(apiLog.posts.length, 0)

    // 2. Signed-in floating chat: starter prompt, personalization, one-shot GPS, idempotent retry
    currentUserId = 101
    await page.goto(baseUrl + '/?u=member')
    await page.getByRole('button', { name: 'Trợ lý di sản' }).click()
    await page.getByRole('button', { name: /Huế trong 2 ngày/ }).click()
    await page.getByRole('button', { name: /Tùy chọn/ }).click()
    await page.getByLabel('Cá nhân hóa hội thoại').check()
    await page.getByLabel('Gửi vị trí GPS chỉ cho câu này').check()

    apiLog.nextPostStatus = 503
    await page.getByRole('button', { name: 'Gửi câu hỏi' }).click()
    await page.getByText('Dịch vụ tạm bận.').waitFor()
    assert.equal(apiLog.posts.length, 1)
    const firstReq = apiLog.posts[0].body
    assert.equal(firstReq.tinNhanTruocId, 0)
    assert.equal(firstReq.caNhanHoa, true)
    assert.equal(firstReq.soNgay, undefined)
    assert.equal(firstReq.viDo, 16.4637)
    assert.equal(firstReq.kinhDo, 107.5909)
    assert.match(firstReq.maYeuCau, /^[0-9a-f-]{36}$/i)

    await page.getByRole('button', { name: 'Gửi lại' }).click()
    await page.getByText('Chi phí dự kiến').waitFor()
    assert.equal(apiLog.posts.length, 2)
    const retryReq = apiLog.posts[1].body
    assert.equal(retryReq.maYeuCau, firstReq.maYeuCau)
    assert.equal(retryReq.viDo, undefined)
    assert.equal(await page.evaluate(() => window.__geoCalls), 1)

    // Verify timeline, costs, over-budget, reference cards, copy, feedback, and ProposalSave
    assert.equal(await page.locator('.ta-day').count(), 2)
    assert.equal(await page.locator('.ta-stop').count(), 3)
    assert.equal(await page.locator('.ta-over').count(), 1)
    assert.equal(await page.locator('.ta-refs li').count(), 2)
    assert.equal(await page.locator('.ta-warning').count(), 1)

    await page.getByRole('button', { name: 'Sao chép' }).click()
    await page.getByRole('button', { name: 'Đã chép' }).waitFor()

    await page.getByRole('button', { name: 'Hữu ích', exact: true }).click()
    assert.equal(apiLog.feedbacks.length, 1)
    assert.deepEqual(apiLog.feedbacks[0].body, { huuIch: true })

    await page.locator('.ta-proposal summary').click()
    await page.getByRole('button', { name: 'Lưu vào hành trình' }).click()
    await page.getByRole('link', { name: 'Mở hành trình vừa lưu' }).waitFor()
    assert.equal(apiLog.trips.length, 1)

    // 3. Expand to /tro-ly: floating assistant does not render; selected chat stays synced
    await page.getByRole('link', { name: 'Mở trang trợ lý' }).click()
    await page.waitForURL('**/tro-ly')
    await page.locator('.ta-page').waitFor()
    assert.equal(await page.locator('.dcds-chat').count(), 0)
    await page.getByText('Chi phí dự kiến').waitFor()
    assert.equal(await page.locator('.ta-list button[aria-current="true"]').count(), 1)

    // 4. Denied GPS shows error but lets user retry without GPS
    await page.evaluate(() => { window.__geoDeny = true })
    await page.getByRole('button', { name: /Ngày đi & tùy chọn/ }).click()
    await page.getByLabel('Gửi vị trí GPS chỉ cho câu này').check()
    await page.locator('.ta-compose textarea').fill('Có gì gần tôi?')
    await page.getByRole('button', { name: 'Gửi câu hỏi' }).click()
    await page.getByText(/Không lấy được vị trí/).waitFor()
    assert.equal(apiLog.posts.length, 2, 'Failed GPS must not call backend')

    // 5. 409 conflict reloads thread, preserves draft, and next retry uses updated tinNhanTruocId + new maYeuCau
    apiLog.nextPostStatus = 409
    await page.getByRole('button', { name: 'Gửi lại' }).click()
    await page.getByText('Phản hồi từ tab khác').waitFor()
    assert.equal(await page.locator('.ta-compose textarea').inputValue(), 'Có gì gần tôi?')
    const conflictReq = apiLog.posts[2].body
    assert.equal(conflictReq.tinNhanTruocId, 202)

    await page.getByRole('button', { name: /Ngày đi & tùy chọn/ }).click()
    await page.locator('.ta-compose select[name="days"]').selectOption('3')
    await page.getByRole('button', { name: 'Gửi lại' }).click()
    await page.waitForFunction(() => document.querySelectorAll('.ta-reply').length === 3)
    const afterConflict = apiLog.posts[3].body
    assert.equal(afterConflict.tinNhanTruocId, 204)
    assert.notEqual(afterConflict.maYeuCau, conflictReq.maYeuCau)
    assert.equal(afterConflict.soNgay, 3)

    // 6. Legacy chat without boSung renders cleanly
    await page.getByRole('button', { name: /Hội thoại cũ Huế/ }).click()
    await page.getByText('08:30').waitFor()
    assert.equal(await page.locator('.ta-costs').count(), 0)

    // 7. User 102 (choPhepCaNhanHoa=false) cannot see user 101 history and personalization checkbox is disabled
    currentUserId = 102
    await page.getByRole('button', { name: 'User 102' }).click()
    await page.getByText('Bạn muốn khám phá điều gì?').waitFor()
    assert.equal(await page.getByText('Hội thoại cũ Huế').count(), 0)
    await page.getByRole('button', { name: /Ngày đi & tùy chọn/ }).click()
    assert.equal(await page.getByLabel('Cá nhân hóa hội thoại').isDisabled(), true)

    // 8. Narrow mobile viewport (360px) overflow checks on both surfaces
    await page.setViewportSize({ width: 360, height: 740 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false)

    currentUserId = 101
    await page.goto(baseUrl + '/?u=member')
    await page.getByRole('button', { name: 'Trợ lý di sản' }).click()
    await page.locator('.ta-compact').waitFor()
    await page.getByText('Lịch trình cũ').waitFor()
    await page.getByRole('button', { name: 'Lịch sử' }).click()
    await page.locator('.ta-list button').first().click()
    await page.locator('.ta-compact .ta-costs').first().waitFor()
    await page.locator('.ta-proposal summary').first().click()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false)
    assert.equal(await page.locator('.ta-thread').evaluate(el => el.scrollWidth > el.clientWidth), false)
    await page.getByRole('link', { name: 'Mở trang trợ lý' }).click()
    await page.waitForURL('**/tro-ly')
    await page.reload()
    await page.locator('.ta-page .ta-costs').first().waitFor()
    assert.equal(await page.locator('.ta-thread').evaluate(el => el.scrollWidth > el.clientWidth), false)
    assert.equal(await page.locator('.ta-reply').count(), 3)

    assert.deepEqual(errors, [], 'Unexpected console or page errors: ' + errors.join('; '))
  } finally {
    await browser.close()
    await server.close()
  }
})
