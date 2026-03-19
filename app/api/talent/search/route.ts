import { NextRequest, NextResponse } from 'next/server'
import { getCollection } from '@/app/lib/mongo/mongodb-serverMcp'
import Fuse from 'fuse.js'

// Mongo collection name
const DEFAULT_COLLECTION = process.env.TALENT_COLLECTION || 'Talent_202509'
const LIKE_COLLECTION = process.env.TALENT_LIKE_COLLECTION || 'Talent_Like'

// Ensure Node.js runtime (Fuse.js relies on Node APIs; Edge runtime may fail)
export const runtime = 'nodejs'

// POST /api/talent/search
// body: { schools?: string[], degreeTiers?: string[], majors?: string[], keyword?: string, flags?: { is_985?: boolean, is_211?: boolean }, page?: number, pageSize?: number }
export async function POST(req: NextRequest) {
  try {
    const maskPhone = (p?: string) => {
      if (!p) return ''
      const d = String(p).replace(/\D/g, '')
      if (d.length < 7) return p
      return d.slice(0, 3) + '**' + d.slice(-4)
    }
    const maskEmail = (e?: string) => {
      if (!e) return ''
      const m = String(e).split('@')
      if (m.length !== 2) return e
      const [u, h] = m
      return (u ? u[0] : '') + '*@' + h
    }

    const toArray = (v: any): any[] => Array.isArray(v) ? v : (v ? [v] : [])

    const normalize = (d: any, extra: any = {}) => {
      // Base identifiers
      const source = d?.source || d?.basename || d?.file_path || d?.path || d?.filename || ''
      const file_path = d?.file_path || d?.path || d?.basename || d?.filename || source || d?._id?.toString?.() || ''

      // Result/meta fields
      const result = d?.result || {}
      const meta = d?.meta || {}

      const result_filename = result?.filename || meta?.filename || ''
      const confidence = typeof result?.confidence === 'number' ? result.confidence : (typeof meta?.confidence === 'number' ? meta.confidence : undefined)

      const name = d?.name || result?.name || meta?.name || ''
      const current_title = result?.current_title || d?.current_title || meta?.current_title || ''
      const expected_title = result?.expected_title || d?.expected_title || meta?.expected_title || ''
      const city = result?.city || d?.city || meta?.city || ''
      const exp_years = Number(result?.exp_years ?? d?.exp_years ?? meta?.exp_years ?? NaN)

      const school = d?.school || d?.university || result?.university || result?.school || meta?.school || meta?.university || ''
      const degree_tier = d?.degree_tier || d?.degree || result?.degree || meta?.degree_tier || meta?.degree || ''
      const major = d?.major || result?.major || meta?.major || ''
      const edu_period = result?.edu_period || meta?.edu_period || ''
      const educations = result?.educations || meta?.educations || d?.educations || []

      const phone_raw = result?.phone || d?.phone || meta?.phone || ''
      const email_raw = result?.email || d?.email || meta?.email || ''
      const phone_masked = maskPhone(phone_raw)
      const email_masked = maskEmail(email_raw)

      const skills = result?.skills || d?.skills || meta?.skills || []
      const skills_detail = d?.skills_detail || result?.skills_detail || meta?.skills_detail || []
      const projects = result?.projects || d?.projects || meta?.projects || []
      const internships = result?.internships || d?.internships || meta?.internships || []
      const awards = result?.awards || d?.awards || meta?.awards || []
      const achievements = result?.achievements || d?.achievements || meta?.achievements || []
      const summary = d?.summary || result?.note || result?.summary || meta?.summary || ''

      // Derived tokens for search
      const projects_title_tokens = toArray(projects).map((p: any) => p?.title).filter(Boolean)
      const skills_tokens = toArray(skills).map((s: any) => String(s))
      const name_tokens = name ? [name] : []

      return {
        ...d,
        // base metadata
        source,
        file_path,
        result_filename,
        confidence,
        // key profile
        name,
        current_title,
        expected_title,
        city,
        exp_years: isNaN(exp_years) ? undefined : exp_years,
        // education
        school,
        degree_tier,
        major,
        edu_period,
        educations,
        // contacts (masked for list usage)
        phone_masked: phone_masked,
        email_masked: email_masked,
        // skills & projects
        skills,
        skills_detail,
        projects,
        internships,
        awards,
        achievements,
        summary,
        // tokens
        projects_title_tokens,
        skills_tokens,
        name_tokens,
        // passthrough
        ...extra,
      }
    }
    const body = await req.json()
    const {
      schools = [],
      degreeTiers = [],
      majors = [],
      keyword = '',
      flags = {},
      requireMajorMatch = undefined as unknown as (0 | 1 | undefined),
      collection,
      onlyLiked = false,
      excludeDisliked = false,
      page = 1,
      pageSize = 20,
    } = body || {}

    const p = Math.max(parseInt(String(page), 10) || 1, 1)
    const ps = Math.min(Math.max(parseInt(String(pageSize), 10) || 20, 1), 200)

    const col = await getCollection<any>(collection || DEFAULT_COLLECTION)

    // Build Mongo filter (support aliases across top-level, result.*, meta.*)
    const andParts: any[] = []

    // Global rule 1: only include school_match==1
    andParts.push({ $or: [ { 'result.school_match': 1 }, { school_match: 1 } ] })

    // Global rule 2: only include degree_match==1（默认只搜本科及以上）
    andParts.push({ $or: [ { 'result.degree_match': 1 }, { degree_match: 1 } ] })

    if (Array.isArray(schools) && schools.length) {
      andParts.push({ $or: [
        { school: { $in: schools } },
        { university: { $in: schools } },
        { 'result.university': { $in: schools } },
        { 'result.school': { $in: schools } },
        { 'meta.school': { $in: schools } },
        { 'meta.university': { $in: schools } },
      ]})
    }
    if (Array.isArray(degreeTiers) && degreeTiers.length) {
      andParts.push({ $or: [
        { degree_tier: { $in: degreeTiers } },
        { degree: { $in: degreeTiers } },
        { 'result.degree': { $in: degreeTiers } },
        { 'meta.degree_tier': { $in: degreeTiers } },
        { 'meta.degree': { $in: degreeTiers } },
      ]})
    }
    if (Array.isArray(majors) && majors.length) {
      const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const rxMajors = majors.map((m: string) => new RegExp(esc(m), 'i'))
      andParts.push({ $or: [
        { major: { $in: majors } },
        { 'result.major': { $in: majors } },
        { 'meta.major': { $in: majors } },
        // filename fuzzy contains any selected major
        ...rxMajors.flatMap((rx: RegExp) => ([
          { 'result.filename': { $regex: rx } },
          { source: { $regex: rx } },
          { filename: { $regex: rx } },
          { basename: { $regex: rx } },
          { file_path: { $regex: rx } },
          { path: { $regex: rx } },
        ])),
      ]})
    }
    if (flags?.is_985 === true) andParts.push({ is_985: true })
    if (flags?.is_211 === true) andParts.push({ is_211: true })

    // Major match control from UI: 1 means只要major_match=1; 0表示限定major_match=0（无限制）
    if (requireMajorMatch === 1) {
      andParts.push({ $or: [ { 'result.major_match': 1 }, { major_match: 1 } ] })
    } else if (requireMajorMatch === 0) {
      andParts.push({ $or: [ { 'result.major_match': 0 }, { major_match: 0 } ] })
    }

    // 根据喜欢/不喜欢记录进行全局过滤
    if ((onlyLiked || excludeDisliked) && collection) {
      try {
        const likeCol = await getCollection<any>(LIKE_COLLECTION)
        const likeDocs = await likeCol
          .find({ collection })
          .project({ file_path: 1, status: 1 })
          .toArray()

        const likedPaths = likeDocs
          .filter((d: any) => d.status === 'liked')
          .map((d: any) => d.file_path)
          .filter(Boolean)

        const dislikedPaths = likeDocs
          .filter((d: any) => d.status === 'disliked')
          .map((d: any) => d.file_path)
          .filter(Boolean)

        const buildPathOr = (paths: string[]) => ({
          $or: [
            { file_path: { $in: paths } },
            { path: { $in: paths } },
            { source: { $in: paths } },
            { filename: { $in: paths } },
            { basename: { $in: paths } },
          ],
        })

        if (onlyLiked && likedPaths.length) {
          // 只保留在喜欢列表中的记录：任一标识字段命中 likedPaths 即可
          andParts.push(buildPathOr(likedPaths))
        }
        if (excludeDisliked && dislikedPaths.length) {
          // 排除不喜欢：任一标识字段命中 dislikedPaths 的记录全部剔除
          andParts.push({ $nor: [buildPathOr(dislikedPaths)] })
        }
      } catch (e) {
        console.error('[talent:search] load like filters failed:', e)
      }
    }

    const filter: any = andParts.length ? { $and: andParts } : {}

    // If keyword provided, do server-side Fuse fuzzy search on a prefiltered candidate set
    if (keyword && typeof keyword === 'string' && keyword.trim().length > 0) {
      // Candidate cap to keep performance predictable
      const CANDIDATE_LIMIT = 5000
      const kw = keyword.trim()
      const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const tokens = kw.split(/\s+/).filter(Boolean)
      const contiguous = kw.replace(/\s+/g, '')

      // build regexes
      const rxFull = new RegExp(escape(kw), 'i')
      const rxNoSpace = contiguous ? new RegExp(escape(contiguous), 'i') : null
      const rxTokens = tokens.map(t => new RegExp(escape(t), 'i'))

      const fields = [
        'name', 'school', 'university', 'major', 'degree', 'degree_tier',
        'result.name', 'result.university', 'result.school', 'result.major', 'result.degree',
        'meta.name', 'meta.school', 'meta.university', 'meta.major', 'meta.degree',
        // filename related
        'result.filename', 'source', 'filename', 'basename', 'file_path', 'path',
        'skills_detail', 'skills', 'summary', 'experiences'
      ]

      // OR group for full string and no-space variant
      const orFull: any[] = []
      for (const f of fields) {
        orFull.push({ [f]: { $regex: rxFull } })
        if (rxNoSpace) orFull.push({ [f]: { $regex: rxNoSpace } })
      }

      // AND of tokens (each token must appear in any of the fields)
      const andTokens = rxTokens.length > 1
        ? rxTokens.map(rx => ({ $or: fields.map(f => ({ [f]: { $regex: rx } })) }))
        : []

      let mongoQuery: any
      if (andTokens.length) {
        mongoQuery = { $and: [ ...(Object.keys(filter).length ? [filter] : []), { $or: orFull }, ...andTokens ] }
      } else {
        mongoQuery = Object.keys(filter).length ? { $and: [filter, { $or: orFull }] } : { $or: orFull }
      }

      const candidatesRaw = await col
        .find(mongoQuery, { projection: { /* return whole doc for now */ } })
        // Deterministic sort to avoid duplicates across pages
        .sort({ updatedAt: -1, _id: 1 })
        .limit(CANDIDATE_LIMIT)
        .toArray()
      const candidates = candidatesRaw.map((d: any) => normalize(d))

      const fuse = new Fuse(candidates, {
        keys: [
          // High weight
          { name: 'name', weight: 0.35 },
          { name: 'name_tokens', weight: 0.15 },
          { name: 'current_title', weight: 0.15 },
          { name: 'expected_title', weight: 0.15 },
          { name: 'skills', weight: 0.15 },
          { name: 'skills_tokens', weight: 0.1 },
          // Medium weight
          { name: 'school', weight: 0.1 },
          { name: 'major', weight: 0.1 },
          { name: 'projects_title_tokens', weight: 0.08 },
          { name: 'skills_detail', weight: 0.06 },
          // Optional pinyin tokens if present
          { name: 'name_pinyin', weight: 0.08 },
          { name: 'name_pinyin_initials', weight: 0.05 },
          { name: 'skills_pinyin', weight: 0.05 },
          { name: 'skills_pinyin_initials', weight: 0.03 },
        ],
        threshold: 0.38,
        distance: 100,
        minMatchCharLength: 1,
        ignoreLocation: true,
        includeScore: true,
        includeMatches: true,
      })

      const results = fuse.search(keyword)
      const total = results.length
      const start = (p - 1) * ps
      const pageItems = results
        .slice(start, start + ps)
        .map(r => normalize(r.item, { _score: r.score, _matches: r.matches }))

      return NextResponse.json({ success: true, total, page: p, pageSize: ps, items: pageItems })
    }

    // No keyword: plain filtered pagination from Mongo
    const total = await col.countDocuments(filter)
    const raw = await col
      .find(filter)
      // Deterministic sort to avoid duplicates across pages
      .sort({ updatedAt: -1, _id: 1 })
      .skip((p - 1) * ps)
      .limit(ps)
      .toArray()

    const items = raw.map((d: any) => normalize(d))
    return NextResponse.json({ success: true, total, page: p, pageSize: ps, items })
  } catch (e: any) {
    console.error('[talent:search] error:', e)
    return NextResponse.json({ success: false, error: e?.message || 'Search failed' }, { status: 500 })
  }
}
