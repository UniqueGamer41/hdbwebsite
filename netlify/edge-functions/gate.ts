import type { Config, Context } from '@netlify/edge-functions'
import { canView, loadSettings } from '../shared/session.ts'

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Enter the password</title>
<style>
@font-face{font-family:Rosarivo;src:url(/fonts/rosarivo-latin-400-normal.woff2)}
@font-face{font-family:'Alegreya Sans';src:url(/fonts/alegreya-sans-latin-400-normal.woff2)}
*{box-sizing:border-box;margin:0}
body{min-height:100svh;display:grid;place-items:center;background:#08090d;color:#e8ecef;font:1.0625rem/1.5 "Alegreya Sans",Optima,Candara,sans-serif;padding:1.5rem}
main{width:min(22rem,100%);text-align:center}
.eyes{display:flex;justify-content:center;gap:1.5rem;margin-bottom:2.5rem}
.eyes svg{width:4.6rem;animation:blink 6s infinite}.eyes svg:last-child{rotate:y 180deg}
@keyframes blink{0%,46%,50%,100%{transform:scaleY(1)}48%{transform:scaleY(.05)}}
@media (prefers-reduced-motion:reduce){.eyes svg{animation:none}}
h1{font:400 2rem/1.15 Rosarivo,"Bodoni 72",Didot,Georgia,serif;margin-bottom:.6rem;text-wrap:balance}
p{color:#a9b3bd}
form{margin-top:2rem;display:grid;gap:.75rem;text-align:left}
label{color:#c9d1d8}
input{width:100%;font:inherit;color:inherit;background:#12151c;border:1px solid #37414d;border-radius:.6rem;padding:.8rem 1rem}
button{font:inherit;font-weight:700;border:0;border-radius:.6rem;padding:.85rem 1rem;background:#e8a9a1;color:#1b0d0e;cursor:pointer}
button:hover{background:#f0bdb6}button:disabled{opacity:.6}
:focus-visible{outline:2px solid #e8a9a1;outline-offset:3px}
#error{color:#f3b6ae;min-height:1.5em}
</style>
</head>
<body>
<main>
<div class="eyes" aria-hidden="true"><svg viewBox="0 0 100 64"><defs><radialGradient id="g"><stop offset="0" stop-color="#f7dd8a"/><stop offset=".55" stop-color="#d9a441"/><stop offset="1" stop-color="#6d4313"/></radialGradient></defs><path d="M2 22C24 2 66-2 98 40 74 66 26 68 2 22Z" fill="url(#g)"/><ellipse cx="52" cy="33" rx="9" ry="23" fill="#060608"/></svg><svg viewBox="0 0 100 64"><defs><radialGradient id="g"><stop offset="0" stop-color="#f7dd8a"/><stop offset=".55" stop-color="#d9a441"/><stop offset="1" stop-color="#6d4313"/></radialGradient></defs><path d="M2 22C24 2 66-2 98 40 74 66 26 68 2 22Z" fill="url(#g)"/><ellipse cx="52" cy="33" rx="9" ry="23" fill="#060608"/></svg></div>
<h1>This page is private</h1>
<p>Enter the password you were given to open it.</p>
<form>
<label for="p">Password</label>
<input id="p" type="password" autocomplete="current-password" required autofocus>
<button>Open</button>
<p id="error" role="alert"></p>
</form>
</main>
<script>
const f=document.querySelector('form'),b=f.querySelector('button'),e=document.getElementById('error')
f.addEventListener('submit',async ev=>{ev.preventDefault();b.disabled=true;e.textContent=''
try{const r=await fetch('/api/enter',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:f.p.value})})
if(r.ok)return location.reload()
e.textContent=r.status===429?'Too many tries. Wait a minute, then try again.':(await r.json()).error}
catch{e.textContent='No connection. Check your internet and try again.'}
b.disabled=false;f.p.select()})
</script>
</body>
</html>`

export default async (req: Request, context: Context) => {
  try {
    if (await canView(req, await loadSettings(context))) return
  } catch (error) {
    // The page itself holds no photos or wishes; the APIs that do refuse on their own.
    console.error('Could not read site settings', error)
    return
  }
  return new Response(page, { status: 401, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } })
}

export const config: Config = { path: ['/', '/index', '/index.html'] }
