// Headless browser verification against the live Docker Nginx frontend on http://127.0.0.1:8181
const assert = require('node:assert/strict')
const { existsSync } = require('node:fs')
const { chromium } = require('playwright-core')

const BASE = process.env.DCDS_WEB_URL || 'http://127.0.0.1:8181'
const browserPath = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find(existsSync)

async function main() {
  assert(browserPath, 'Chrome/Edge not found')
  const browser = await chromium.launch({ executablePath: browserPath, headless: true })
  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } })
    const page = await context.newPage()
    const consoleErrors = []
    const failedResponses = []

    page.on('pageerror', err => consoleErrors.push(`pageerror: ${err.message}`))
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(`console.error: ${msg.text()}`)
    })
    page.on('response', res => {
      const url = res.url()
      if (url.startsWith(BASE) && res.status() >= 400) {
        failedResponses.push(`${res.status()} ${url}`)
      }
    })

    // 1. Home page + security headers
    const homeRes = await page.goto(BASE + '/', { waitUntil: 'networkidle' })
    assert.equal(homeRes.status(), 200)
    assert.equal(homeRes.headers()['x-content-type-options'], 'nosniff')
    assert.equal(homeRes.headers()['x-frame-options'], 'SAMEORIGIN')
    await page.waitForSelector('h1', { timeout: 10000 })

    // 2. Public SPA routes + hard reload verification
    for (const route of ['/kham-pha', '/trai-nghiem', '/luu-tru-an-uong', '/bang-xep-hang', '/dang-nhap']) {
      const res = await page.goto(BASE + route, { waitUntil: 'networkidle' })
      assert.equal(res.status(), 200, `Route ${route} should return 200`)
      assert.match(res.headers()['content-type'] || '', /text\/html/, `Route ${route} should return HTML`)
    }

    // 3. Navigate into a heritage detail page from /kham-pha and check images load
    await page.goto(BASE + '/kham-pha', { waitUntil: 'networkidle' })
    const detailLink = page.locator('a[href^="/di-san/"]').first()
    await detailLink.waitFor({ state: 'visible', timeout: 10000 })
    const href = await detailLink.getAttribute('href')
    assert(href, 'Expected heritage link on /kham-pha')
    await page.goto(BASE + href, { waitUntil: 'networkidle' })
    await page.waitForSelector('h1', { timeout: 10000 })
    const brokenImages = await page.evaluate(() =>
      Array.from(document.images).filter(img => img.complete && img.naturalWidth === 0).map(img => img.src)
    )
    assert.deepEqual(brokenImages, [], `Broken images on ${href}: ${brokenImages.join(', ')}`)

    // 4. Mobile viewport check (no horizontal overflow)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(BASE + '/kham-pha', { waitUntil: 'networkidle' })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert(overflow <= 2, `Horizontal overflow on mobile /kham-pha: ${overflow}px`)

    assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join(' | ')}`)
    assert.deepEqual(failedResponses, [], `Failed responses: ${failedResponses.join(' | ')}`)
    console.log(`Docker browser test passed (${href}, 0 console errors, 0 failed requests, mobile OK)`)
  } finally {
    await browser.close()
  }
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
