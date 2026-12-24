// scripts/build-planner-sales.ts — แปลงไฟล์หน้าขายของ gafiw (HTML ไฟล์เดียว รูปฝัง base64) → public/planner/index.html + public/images/planner/sales/*
//   npx tsx scripts/build-planner-sales.ts <sale.html> [รูปเด็กถือแท็บเล็ต] [รูปแบนเนอร์ปิดท้าย]
// gafiw แก้แบบเมื่อไหร่ รันใหม่ได้เลย — ห้ามแก้ public/planner/index.html ด้วยมือ. ข้อความที่หาไม่เจอ = หยุด ไม่ปล่อยหน้าที่แก้ไม่ครบ.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { OPEN_THEMES, PLANNER_PACKS, PLANNER_PACK_CODES } from '../lib/planner/config'

const [src, mascot, banner] = process.argv.slice(2)
const IMG = 'public/images/planner'
const OUT = `${IMG}/sales`

async function main() {
  if (!src) throw new Error('usage: tsx scripts/build-planner-sales.ts <sale.html> [mascot] [banner]')
  let h = readFileSync(src, 'utf8').replace(/\r\n/g, '\n')
  const swap = (a: string | RegExp, b: string) => {
    const n = typeof a === 'string' ? h.split(a).length - 1 : (h.match(new RegExp(a.source, a.flags.replace('g', '') + 'g')) ?? []).length
    if (n !== 1) throw new Error(`expected exactly one match, found ${n}: ${String(a).slice(0, 90)}`)
    h = h.replace(a, () => b)
  }

  // ส่วนที่ตัวแสดง artifact ฉีดไว้ต้น <head> — ไม่ใช่ของหน้าเว็บ
  swap(/(?<=<head>)<!-- frame-runtime -->[\s\S]*?(?=<meta charset)/, '\n')

  // ไฮไลท์: แบบเดิมวางแถบตาม % ของกล่องบรรทัด แต่ฟอนต์ไทยกล่องสูงกว่าตัวอักษรมาก แถบจึงตกลงใต้ตัวหนังสือ → วางตามขนาดตัวอักษร (em)
  swap('background:linear-gradient(transparent 52%,var(--hl) 52%,var(--hl) 92%,transparent 92%)', 'background:linear-gradient(var(--hl),var(--hl)) no-repeat 0 calc(50% + .17em)/100% .46em')

  mkdirSync(OUT, { recursive: true })
  const kept = new Set<string>()
  const put = (buf: Buffer, ext: string) => {
    const name = `${createHash('sha256').update(buf).digest('hex').slice(0, 12)}.${ext}`
    writeFileSync(`${OUT}/${name}`, buf)
    kept.add(name)
    return `/images/planner/sales/${name}`
  }
  h = h.replace(/data:image\/(webp|png|jpeg);base64,([A-Za-z0-9+/=]+)/g, (_, t: string, b: string) => put(Buffer.from(b, 'base64'), t === 'jpeg' ? 'jpg' : t))

  // รูปตัวละครที่แก้แล้ว (Drive 1DmZNBwP74efxA1rSn5y9FXGDPasbp4Wb)
  if (mascot) swap(/(?<=<img class="mascot" src=")[^"]+/, put(await sharp(mascot).resize(1000).webp({ quality: 86 }).toBuffer(), 'webp'))
  if (banner) swap(/(?<=<img class="final-art" src=")[^"]+/, put(await sharp(banner).resize(1983).webp({ quality: 86 }).toBuffer(), 'webp'))

  // ปก 2 ธีม → ชื่อไฟล์คงที่ ให้หน้าฟอร์มใช้ร่วมกัน
  for (const [id, n] of [['thA', 1], ['thB', 2]] as const) {
    const p = new RegExp(`id="${id}" src="([^"]+)"`).exec(h)?.[1]
    if (!p) throw new Error(`cover ${id} not found`)
    writeFileSync(`${IMG}/cover-${n}.webp`, readFileSync(`public${p}`))
  }

  // ปุ่มเลือกแพ็ก → ฟอร์มสั่ง พร้อมธีมและชื่อที่เลือกไว้
  for (const c of PLANNER_PACK_CODES) {
    const p = PLANNER_PACKS[c]
    if (!h.includes(`{id:"${p.id}",u:SHOP,`) || !h.includes(`w:${p.fullBaht},n:${p.baht},`)) throw new Error(`price of ${p.id} on the sales page differs from lib/planner/config.ts`)
    swap(`{id:"${p.id}",u:SHOP,`, `{id:"${p.id}",u:"/planner/order?pack=${p.id}",`)
  }
  swap(/\/\* ลิงก์หน้าจ่ายเงินของแต่ละแพ็ก[^*]*\*\/\n/, '')
  swap('const SHOP="https://bazichart.mumate.co/v2/shop";\n', '')

  // ลำดับจริง: กรอกก่อน แล้วจ่าย (ตามแบบหน้าชำระเงินของ gafiw)
  swap('เลือกแพ็กที่ชอบ ชำระเงินบนเว็บ Mumate แล้วเลือกธีมปก ใส่ชื่อบนปก และกรอกวันเดือนปีเกิดของคุณ', 'เลือกแพ็กที่ชอบ เลือกธีมปก ใส่ชื่อบนปก กรอกวันเดือนปีเกิดและอีเมล แล้วชำระเงินบนเว็บ Mumate')
  swap('เลือกแพ็กในหน้านี้ ชำระเงินบนเว็บ Mumate แล้วเลือกธีมปก ใส่ชื่อบนปก และกรอกวันเดือนปีเกิด ระบบจะทำเล่มเฉพาะคุณแล้วส่ง PDF ทางอีเมล', 'เลือกแพ็กในหน้านี้ เลือกธีมปก ใส่ชื่อบนปก กรอกวันเดือนปีเกิดและอีเมล แล้วชำระเงินบนเว็บ Mumate ระบบจะทำเล่มเฉพาะคุณ ให้ดาวน์โหลดจากหน้าเว็บเมื่อทำเล่มเสร็จ')

  // Delivery is website-only. Keep original reference swaps above for generation.
  for (const [a,b] of Object.entries({"ส่งทางอีเมลภายใน 1 ชั่วโมง":"ดาวน์โหลดจากหน้าเว็บเมื่อทำเล่มเสร็จ","ภายใน 1 ชม.</b><span>รับ PDF ทางอีเมล":"ทำเฉพาะคุณ</b><span>ดาวน์โหลดจากหน้าเว็บ","แล้วส่ง PDF ถึงอีเมล":"ดาวน์โหลด PDF เมื่อทำเล่มเสร็จ","ส่งถึงอีเมลภายใน 1 ชม.":"ติดตามและดาวน์โหลดจากหน้าเว็บ","รับ PDF ทางอีเมล":"รับ PDF จากหน้าเว็บ","ไฟล์แพลนเนอร์ส่งถึงอีเมลของคุณภายใน 1 ชั่วโมง พร้อมเริ่มวางแผนปี 2027":"ติดตามคิวและดาวน์โหลด PDF เมื่อทำเล่มเสร็จจากหน้า Planner ของฉัน","ส่งถึงอีเมลของคุณภายใน 1 ชั่วโมง":"ดาวน์โหลดได้เมื่อทำเล่มเสร็จจากหน้า Planner ของฉัน"})) h = h.replaceAll(a,b)
  swap('<a class="btn ghost" href="#inside">ในเล่มมีอะไรบ้าง</a>', '<a class="btn ghost" href="#inside">ในเล่มมีอะไรบ้าง</a><a class="btn ghost" href="/planner/my">Planner ของฉัน</a>')
  // ธีมที่ตัวสร้างเล่มยังทำไม่ได้ → โชว์แต่เลือกไม่ได้
  for (const t of [1, 2] as const) {
    if ((OPEN_THEMES as readonly number[]).includes(t)) continue
    h = h.replace(new RegExp(`(<button type="button" class="thopt" data-t="${t}")( aria-pressed="[^"]*")`), '$1 disabled$2').replace(new RegExp(`<b>ธีม ${t}</b>`), `<b>ธีม ${t} เร็วๆ นี้</b>`)
    if (!h.includes(`data-t="${t}" disabled`)) throw new Error(`theme ${t} option not found`)
  }
  swap('  inp.oninput=()=>{', `  pick(${OPEN_THEMES[0]});
  document.addEventListener("click",e=>{const a=e.target.closest("a[data-pack]");if(!a)return;const u=new URL(a.href);const t=opts.find(o=>o.getAttribute("aria-pressed")==="true");if(t)u.searchParams.set("theme",t.dataset.t);const n=inp.value.trim();if(n)u.searchParams.set("name",n);a.href=u.href});
  inp.oninput=()=>{`)
  // ช่วงปิดท้าย (จอกว้าง): ตัวหนังสือทับรูปมาสคอตจนอ่านไม่ออก → ตัวขาวบนแถบไล่สีกรมท่า (เอ็ม 2026-12-21)
  swap('</style>', '.thopt:disabled{opacity:.55;cursor:not-allowed}\n@media(min-width:761px){.final::after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(90deg,rgba(11,26,74,.86) 0%,rgba(11,26,74,.7) 40%,rgba(11,26,74,0) 74%)}.final .wrap{z-index:1}.final h2,.final p{color:#fff}}@media(max-width:760px){.final .wrap{align-items:center;text-align:center;gap:14px;padding:26px max(6vw,20px) 44px}.final h2{text-wrap:balance}.final .wrap>p{font-size:16px;max-width:32ch;text-wrap:pretty}.final .wrap>.btn{width:100%;max-width:340px;justify-content:center;text-align:center}}\n</style>')

  // head: ชื่อหน้า การ์ดแชร์ และ GTM ตัวเดียวกับ pages/_app.tsx
  swap(/<title>[^<]*<\/title>/, '<title>MU MY PLAN 2027 แพลนเนอร์จากดวงของคุณ · Mumate</title>')
  swap(/<meta name="claude:search"[^>]*>\n?/, '')
  swap('<link rel="preconnect" href="https://fonts.googleapis.com">', `<link rel="canonical" href="https://bazichart.mumate.co/planner">
<link rel="icon" href="/favicon.ico">
<meta property="og:type" content="website">
<meta property="og:url" content="https://bazichart.mumate.co/planner">
<meta property="og:title" content="MU MY PLAN 2027 แพลนเนอร์จากดวงของคุณ">
<meta property="og:description" content="แพลนเนอร์ PDF 400+ หน้า ทำจากวันเกิดของคุณคนเดียว เริ่มต้น ฿790">
<meta property="og:image" content="https://bazichart.mumate.co/images/planner/cover-1.webp">
<script>(function(w,d,s,l,i){w[l]=w[l]||[];w.gtag=w.gtag||function(){w[l].push(arguments)};var m=d.cookie.match(/(?:^|;\\s*)mumate-ca=([01])/);w.gtag('consent','default',{analytics_storage:(!m||m[1]==='1')?'granted':'denied'});var a=d.cookie.match(/(?:^|;\\s*)mumate-aid=([0-9a-f]{32})/);if(a){w[l].push({user_id:a[1],member_state:'member'})}w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s);j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i;f.parentNode.insertBefore(j,f)})(window,document,'script','dataLayer','GTM-MLZC4FRC')</script>
<link rel="preconnect" href="https://fonts.googleapis.com">`)

  for (const f of readdirSync(OUT)) if (!kept.has(f)) rmSync(`${OUT}/${f}`)
  mkdirSync('public/planner', { recursive: true })
  writeFileSync('public/planner/index.html', h)
  console.log(`public/planner/index.html ${(h.length / 1024).toFixed(0)} KB · ${kept.size} images`)
}
void main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1) })
