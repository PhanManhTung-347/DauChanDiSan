// Isolated browser test for AdminAi: intercepts every API request; no real server writes.
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const path=require('node:path'), fs=require('node:fs/promises')
const root=path.resolve(__dirname,'../frontend')
const load=require('node:module').createRequire(path.join(root,'package.json'))
const {pathToFileURL}=require('node:url')
const fixture=`import React from 'react'
import {createRoot} from 'react-dom/client'
import {BrowserRouter,Route,Routes} from 'react-router-dom'
import {SessionContext} from '/src/features/accounts/session.ts'
import '/src/index.css'
import {AdminLayout} from '/src/features/accounts/AdminLayout.tsx'
import {AdminAi} from '/src/features/accounts/AdminAi.tsx'
createRoot(document.querySelector('main')).render(<SessionContext.Provider value={{profile:{hoTen:'Quản trị viên',nguoiDungId:90,vaiTro:['QUAN_TRI']}}}>
 <BrowserRouter><Routes><Route path="/quan-tri" element={<AdminLayout/>}><Route path="ai" element={<AdminAi/>}/></Route></Routes></BrowserRouter>
</SessionContext.Provider>)`
async function run(browser,baseURL,width){
 const p=await browser.newPage({baseURL,viewport:{width,height:920}})
 p.setDefaultTimeout(6000)
 const errors=[],calls=[]
 const faqs=[{faqId:1,cauHoi:'Làm sao check-in?',traLoi:'Mở trang Check-in và bật GPS.',urlNguon:null,hoatDong:true,phienBan:'AAAAAAAAAAM='}]
 const sources=[{loai:'DI_SAN',nguonId:1,tieuDe:'Đại Nội Huế',diSan:'Đại Nội Huế',tinhThanh:'Huế',slug:'dai-noi-hue',hoatDong:true,tamDungTheoDiSan:false}]
 p.on('pageerror',e=>errors.push(e.message))
 await p.route('**/api/**',route=>{
  const req=route.request(), url=new URL(req.url()), api=url.pathname
  calls.push([req.method(),api])
  if(api==='/api/ai/trang-thai')return route.fulfill({json:{daCauHinh:true,cheDo:'PYTHON',moHinh:'dcds-vi-v3'}})
  if(api==='/api/quan-tri/ai/thong-ke')return route.fulfill({json:{tong:{cauHoi:12,hoiLai:2,thieuDuLieu:1,loi:0,trungBinhMs:180,huuIch:7,khongHuuIch:1},theoKy:[{ky:'2026-12-18',cauHoi:12,hoiLai:2,thieuDuLieu:1,loi:0,trungBinhMs:180,huuIch:7,khongHuuIch:1}],theoYDinh:[{yDinh:'LAP_HANH_TRINH',cauHoi:8},{yDinh:'HOI_VAN_HOA',cauHoi:4}]}})
  if(api==='/api/quan-tri/ai/faq'&&req.method()==='GET')return route.fulfill({json:faqs})
  if(api==='/api/quan-tri/ai/faq'&&req.method()==='POST'){const b=req.postDataJSON();faqs.unshift({faqId:2,...b,phienBan:'AAAAAAAAAAM='});return route.fulfill({status:201,json:{faqId:2}})}
  if(api==='/api/quan-tri/ai/nguon')return route.fulfill({json:sources})
  if(api==='/api/quan-tri/ai/nguon/DI_SAN/1'){sources[0].hoatDong=req.postDataJSON().hoatDong;return route.fulfill({status:204})}
  if(api==='/api/quan-tri/ai/thieu-thong-tin')return route.fulfill({json:[{diSanId:4,ten:'Đại Nội Huế',tinhThanh:'Huế',slug:'dai-noi-hue',thieu:'Giờ mở cửa'}]})
  return route.fulfill({json:[]})
 })
 try{
  await p.goto('/quan-tri/ai')
  await p.getByText('Python · dcds-vi-v3').waitFor()
  await p.getByRole('button',{name:'Câu hỏi thường gặp'}).click()
  await p.getByText('Làm sao check-in?').waitFor()
  await p.getByRole('button',{name:'Thêm câu hỏi'}).click()
  await p.locator('dialog input[name=cauHoi]').fill('Giờ mở cửa Đại Nội?')
  await p.locator('dialog textarea[name=traLoi]').fill('Xem tại trang chi tiết di sản.')
  await p.locator('dialog button[type=submit]').click()
  await p.getByText('Giờ mở cửa Đại Nội?').waitFor()
  await p.getByRole('button',{name:'Nguồn dữ liệu'}).click()
  await p.locator('tbody button').first().click()
  await p.getByRole('button',{name:'Di sản thiếu thông tin'}).click()
  await p.getByText('Giờ mở cửa').waitFor()
  const overflow=await p.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+2)
  assert.equal(overflow,false,'overflow '+width)
  assert.deepEqual(errors,[])
 }finally{await p.close()}
}
;(async()=>{
 const {createServer}=await import(pathToFileURL(load.resolve('vite')).href)
 const cacheDir=await fs.mkdtemp(path.join(__dirname,'.ai-admin-vite-'))
 let browser,server
 try{
  server=await createServer({root,cacheDir,configFile:false,envDir:false,server:{host:'127.0.0.1',port:0,watch:null,hmr:false},plugins:[{name:'f',resolveId(id){if(id==='/f.jsx')return id},load(id){if(id==='/f.jsx')return fixture},configureServer(s){s.middlewares.use((req,res,next)=>{if(!req.url.startsWith('/quan-tri'))return next();res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<meta name="viewport" content="width=device-width"><main class="container admin-stage"></main><script type="module" src="/f.jsx"></script>')})}}]})
  await server.listen();browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  for(const w of [1440,390])await run(browser,server.resolvedUrls.local[0],w)
  console.log('AdminAiBrowser passed')
 }finally{await browser?.close();await server?.close();await fs.rm(cacheDir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
