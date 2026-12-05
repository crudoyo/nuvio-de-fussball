import {curatedCrest} from './crests.js';
/**
 * Branded landscape match cards for Nuvio, with embedded club badges.
 * The URLs are read from fixture providers; unknown or failed images fall back
 * to team initials. Embedding preserves logos in Nuvio/Fire TV SVG renderers.
 */
const badgeCache = new Map();
const MAX_BADGE_BYTES = 240000;
const BADGE_TTL = 4 * 3600000;
const escape = text => String(text ?? '').replace(/[&<>"']/g, x =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[x]);

function safeBadgeUrl(value) {
  try {
    const u = new URL(String(value || ''));
    if (u.protocol !== 'https:' || u.username || u.password || u.port || u.hostname.length > 200 ||
      u.hostname === 'localhost' || u.hostname.endsWith('.local') ||
      u.hostname.endsWith('.internal') || u.hostname.endsWith('.test') ||
      /^(?:\d{1,3}\.){3}\d{1,3}$/.test(u.hostname) || u.hostname.includes(':')) return null;
    return u.href;
  } catch { return null; }
}
function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 4096)
    binary += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return btoa(binary);
}
/**
 * Wikimedia commonly provides team crests as raw SVG, which cannot safely be
 * embedded in the existing image-data URI pipeline. Ask Wikimedia's own
 * thumbnail service for a compact PNG rendition instead.
 */
export function badgeImageUrl(raw) {
  const safe = safeBadgeUrl(raw);
  if (!safe) return null;
  const u = new URL(safe);
  if (u.hostname !== 'upload.wikimedia.org') return safe;
  const match = u.pathname.match(/^\/wikipedia\/(commons|en|de|fr|es|it)\/(?:thumb\/)?([a-f0-9])\/([a-f0-9]{2})\/([^/]+\.svg)(?:\/[^/]+)?$/i);
  if (!match) return safe;
  const [,project,first,second,file]=match;
  return u.origin + '/wikipedia/' + project + '/thumb/' + first + '/' + second
    + '/' + file + '/240px-' + file + '.png';
}
async function retrieveBadge(url, fetcher) {
  let current = badgeImageUrl(url);
  if (!current) return null;
  const host = new URL(current).hostname;
  for (let i=0; i<3; i++) {
    const res = await fetcher(current, {
      redirect:'manual',
      signal:AbortSignal.timeout(5000),
      headers:{accept:'image/png,image/jpeg,image/webp,image/gif'}
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return null;
      const next = new URL(location,current);
      const safe = safeBadgeUrl(next.href);
      // Don't let an external logo source redirect into a different host.
      if (!safe || next.hostname !== host) return null;
      current = badgeImageUrl(safe);
      continue;
    }
    if (!res.ok) return null;
    const type = (res.headers.get('content-type') || '').split(';')[0].toLowerCase();
    const length = Number(res.headers.get('content-length') || 0);
    if (!['image/png','image/jpeg','image/webp','image/gif'].includes(type) ||
        length > MAX_BADGE_BYTES) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_BADGE_BYTES) return null;
    return 'data:' + type + ';base64,' + toBase64(bytes);
  }
  return null;
}
export async function badgeData(url, fetcher = fetch) {
  const imageUrl = badgeImageUrl(url);
  if (!imageUrl) return null;
  const old = badgeCache.get(imageUrl);
  if (old && old.until > Date.now()) return old.value;
  let result = null;
  try {
    result = await retrieveBadge(imageUrl,fetcher);
  } catch { /* Missing, expired or inaccessible image: initials stay visible. */ }
  // Cache successful logos, and retry missing ones after five minutes.
  if (badgeCache.size > 250) badgeCache.clear();
  badgeCache.set(imageUrl, {
    value:result,
    until:Date.now() + (result ? BADGE_TTL : 300000)
  });
  return result;
}
function abbreviate(name) {
  return String(name || '?').replace(/\b(FC|SC|SV|VfL|1\.)\b/gi,'').trim()
    .split(/\s+/).filter(Boolean).slice(0, 3).map(x=>x[0]).join('').toUpperCase().slice(0,3) || '?';
}
function teamRow(name, badge, away) {
  const x=away?578:36, y=away?229:103, labelX=away?558:162;
  const words=name.trim().split(/\s+/);
  const lines=[words.join(' ')];
  if(lines[0].length>17 && words.length>1){
    let split=1;
    for(let i=2;i<words.length;i++){
      if(Math.abs(words.slice(0,i).join(' ').length-words.slice(i).join(' ').length) <
         Math.abs(words.slice(0,split).join(' ').length-words.slice(split).join(' ').length))split=i;
    }
    lines.splice(0,1,words.slice(0,split).join(' '),words.slice(split).join(' '));
  }
  const longest=Math.max(...lines.map(line=>line.length));
  const size=Math.min(40,Math.floor(740/longest))||1;
  const crest=badge
    ? `<image href="${badge}" x="${x+9}" y="${y+9}" width="88" height="88" preserveAspectRatio="xMidYMid meet"/>`
    : `<text x="${x+53}" y="${y+64}" text-anchor="middle" fill="#223955" font-weight="700" font-size="32">${escape(abbreviate(name))}</text>`;
  return `<rect x="${x}" y="${y}" width="106" height="106" rx="18" fill="#edf3f8"/>${crest}
    <text fill="#f3f7fc" font-size="${size}" text-anchor="${away?'end':'start'}">${lines.map((line,i)=>
      `<tspan x="${labelX}" y="${y+53+size*.35+(i-(lines.length-1)/2)*size*1.08}">${escape(line)}</tspan>`).join('')}</text>`;
}

export function competitionHeader(label){
  return `<rect width="720" height="84" fill="#a2cafa"/>
    <g transform="translate(56 42)" stroke="#15263a" stroke-width="2.4" stroke-linejoin="round" fill="none">
      <circle r="17"/><path d="m0-7 7 5-3 8h-8l-3-8z M0-7v-10 M7-2l9-4 M4 6l6 8 M-4 6l-6 8 M-7-2l-9-4"/></g>
    <text x="90" y="52" font-size="${Math.min(31,Math.floor(880/Math.max(1,label.length)))}" font-weight="700" fill="#15263a">${escape(label)}</text>`;
}
export async function teamBadgeData(team, fetcher = fetch) {
  // Prefer known raster crests; fall back to independently provided team data.
  const known=curatedCrest(team?.teamName);
  if(known){
    const data=await badgeData(known,fetcher);
    if(data)return data;
  }
  // A dead primary must not delay the other alternative. Prefer the original
  // league image if both succeed, without an extra team-list lookup here.
  const options=[team?.teamIconUrl,team?.teamIconBackupUrl]
    .filter((url,index,all)=>url && url!==known && all.indexOf(url)===index);
  const images=await Promise.all(options.map(url=>badgeData(url,fetcher)));
  return images.find(Boolean)||null;
}
export async function makeMatchPoster(match, competition, kickoffLabel, matchStatus, fetcher = fetch) {
  const home = match.team1?.teamName || 'Heim', away = match.team2?.teamName || 'Gast';
  const [left, right] = await Promise.all([teamBadgeData(match.team1,fetcher),teamBadgeData(match.team2,fetcher)]);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="405" viewBox="0 0 720 405" font-family="Roboto, sans-serif">
    <rect width="720" height="405" fill="#142236"/>${competitionHeader(competition.name)}
    ${teamRow(home,left,false)}
    <path d="M188 220h132m80 0h132" fill="none" stroke="#43556b" stroke-width="1.5"/>
    <text x="360" y="227" text-anchor="middle" font-size="20" fill="#b9c9dc">VS</text>
    ${teamRow(away,right,true)}
    <path d="M36 352h648" stroke="#43556b" stroke-width="1.5"/>
    <text x="36" y="385" font-size="22" fill="#c6d5e6">${escape(kickoffLabel)}</text>
    <text x="684" y="385" text-anchor="end" font-size="17" fill="#b2c4d9">${escape(matchStatus===kickoffLabel?'':matchStatus)}</text>
  </svg>`;
}

/**
 * Detail heroes crop landscape artwork to a portrait viewport (and may zoom).
 * Keep both crests inside the central 440px of a 1280x720 image. Do not bake
 * the catalog's competition/date/name labels into a backdrop: the app draws
 * those itself and would enlarge or crop them along with the old poster.
 */
export async function makeMatchBackground(match, fetcher = fetch) {
  const [left,right]=await Promise.all([
    teamBadgeData(match.team1,fetcher),teamBadgeData(match.team2,fetcher)
  ]);
  function crest(name,data,x){
    return data
      ? '<image href="'+data+'" x="'+x+'" y="200" width="160" height="160" preserveAspectRatio="xMidYMid meet"/>'
      : '<circle cx="'+(x+80)+'" cy="280" r="72" fill="#173d49" stroke="#73d7aa" stroke-opacity=".4"/>'
        +'<text x="'+(x+80)+'" y="291" font-family="Arial,sans-serif" font-size="30" font-weight="700" fill="#e7f4ef" text-anchor="middle">'+escape(abbreviate(name))+'</text>';
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">'
    +'<defs><radialGradient id="glow"><stop stop-color="#244b53"/><stop offset="1" stop-color="#07151e"/></radialGradient></defs>'
    +'<rect width="1280" height="720" fill="url(#glow)"/>'
    +crest(match.team1?.teamName,left,420)+crest(match.team2?.teamName,right,700)
    +'<text x="640" y="290" font-family="Arial,sans-serif" font-size="24" font-weight="700" fill="#8fe2bb" fill-opacity=".75" text-anchor="middle">VS</text>'
    +'</svg>';
}
