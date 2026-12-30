import sites from './catalog/resource-sites.json' with { type: 'json' }
import paths from './catalog/perspectives.json' with { type: 'json' }
import { sources } from './research.mjs'
import { metrics } from './indicators.mjs'

// Offline discovery only. Plain links never expand the allowlist for source_read.
export function guide(input) {
  if (!input || Object.keys(input).length!==1 || typeof input.query!=='string' || input.query.length>100) throw Error('请填入 100 字以内的学派、话题或站点名。')
  const norm = text=>text.normalize('NFKC').toLowerCase().replace(/labour/g,'labor').replace(/behaviour/g,'behavior')
  const words=norm(input.query.trim()).split(/\s+/)
  const match = text=>words.every(q=>norm(text).includes(q))
  const exact=paths.find(p=>p.id===norm(input.query.trim()))
  const selected=exact?[exact]:paths.filter(p=>match([p.id,p.zh,p.en,p.q,p.question,p.intro,p.introEn,p.tags,...p.tools,...p.sites,...p.data].join(' ')))
  const matches=sites.filter(s=>match([s.id,s.name,s.nameEn,s.topic,s.topicEn,...s.links.flat()].join(' ')))
  const mapped=selected.slice(0,4)
  const ids = new Set(mapped.flatMap(p=>p.sites))
  const articles = new Set(mapped.flatMap(p=>p.readings))
  return {scope:'本地导览。网站链接只供导航，正文用 source_read 核实，真实统计用 economic_data。列表只展示前四项的详细路径。工具是教学建议，不代表学派共识。',
    perspectives:selected.map(p=>[p.id,p.zh,p.en]), paths:mapped.map(({tags,...rest})=>rest),
    sites:[...matches,...sites.filter(s=>ids.has(s.id)&&!matches.includes(s))].slice(0,14).map(s=>({id:s.id,name:s.name,links:s.links.slice(0,2),
      availableTexts:sources.filter(e=>e.site===s.id&&e.keyword).map(e=>e.id)})),
    texts:sources.filter(x=>articles.has(x.id)).map(({id,title,keyword,url})=>({id,title,keyword,url})),
    metrics:metrics.filter(m=>mapped.some(p=>p.data.includes(m.id))||match([m.title,m.titleEn,m.code,m.id].join(' '))).map(m=>[m.id,m.title,m.source])}
}
