import { randomUUID } from 'node:crypto'

const modes = new Set(['DEMO', 'LIVE'])
const access = new Set(['PUBLIC', 'GUEST', 'OWNED', 'WATCH_ONLY'])
const parsedQueries = new WeakSet()
const usdcMint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const fiveMinutes = 300_000
const assetPattern = /^[a-z0-9][a-z0-9-]{0,100}$/
const decimalPattern = /^(?:0|[1-9]\d{0,35})(?:\.\d{1,18})?$/

export class EveError extends Error {
  constructor(code, message, statusCode = 400) {
    super(message)
    this.name = 'EveError'
    this.code = code
    this.statusCode = statusCode
  }
}
function invalid(message) {
  throw new EveError('INVALID_QUERY', message)
}
function evidence(condition) {
  if (!condition) throw new EveError('INVALID_EVIDENCE', 'Evidence failed validation.', 502)
}
function checkScope(scope) {
  if (!scope || !modes.has(scope.mode) || !access.has(scope.access)) invalid('Unknown assistant context.')
  if (scope.access === 'PUBLIC') {
    if (scope.subjectId !== null || scope.accountId !== null) invalid('Public context must omit identity.')
  } else if (![scope.subjectId, scope.accountId].every(id => typeof id === 'string' && id.length > 0 && id.length <= 256)) {
    invalid('An authenticated account context is required.')
  }
  if (scope.access === 'GUEST' && scope.mode !== 'DEMO') invalid('A guest ledger is a Demo context.')
}
function bound(snapshot, scope) {
  if (scope.access === 'PUBLIC' || snapshot.mode !== scope.mode ||
      snapshot.subjectId !== scope.subjectId || snapshot.accountId !== scope.accountId) {
    throw new EveError('SCOPE_MISMATCH', 'Account context changed. Reopen EVE.', 403)
  }
}
function exactKeys(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).every(key => keys.includes(key))
}
function decimal(value) {
  return typeof value === 'string' && decimalPattern.test(value)
}
function validAmount(amount) {
  if (typeof amount !== 'string' || !/^(?:0|[1-9]\d{0,12})(?:\.\d{1,6})?$/.test(amount)) invalid('Enter a positive USDC amount with up to six decimal places.')
  const [whole, fraction = ''] = amount.split('.')
  const units = BigInt(whole + fraction.padEnd(6, '0'))
  if (units <= 0n || units > (1n << 64n) - 1n) invalid('Amount outside the supported range.')
  return units.toString()
}
function checkDraft(input) {
  if (!exactKeys(input, ['from', 'to', 'amount']) || input.from !== 'USDC' || input.to !== 'SOL') invalid('Choose the supported USDC to native SOL pair.')
  validAmount(input.amount)
  return Object.freeze({ from: input.from, to: input.to, amount: input.amount })
}
function classify(text) {
  if (/^(?:prepare (?:a )?(?:trade|swap)|ड्राफ्ट बनाएँ|ट्रेड तैयार करें)[?!.]?$/iu.test(text)) return 'draft'
  if (/^(?:analy[sz]e my portfolio|(?:my )?portfolio(?: summary)?|what (?:do i hold|is my (?:balance|portfolio worth))|mera portfolio|मेरा पोर्टफोलियो|पोर्टफोलियो समझाएँ)[?!.]?$/iu.test(text)) return 'portfolio'
  if (/^(?:explain (?:the |this )?(?:quote|fees|trading fees)|(?:what are |show )?(?:my |the |quote )?fees|शुल्क समझाएँ)[?!.]?$/iu.test(text)) return 'fees'
  if (/^(?:explain (?:this asset|market movement|price movement|[a-z0-9-]+ price movement)|(?:what is (?:the |its )?|show )?(?:selected asset )?price|how (?:has|did) (?:this asset|it) (?:move|change)|बाज़ार समझाएँ|कीमत समझाएँ)[?!.]?$/iu.test(text)) return 'market'
  if (/^(?:simulate a 20% drop|what if (?:the |its )?price (?:drops|falls) 20%|20% गिरावट का अनुमान)[?!.]?$/iu.test(text)) return 'stress'
  return 'clarify'
}
export function validateEveQuery(input) {
  if (parsedQueries.has(input)) return input
  if (!exactKeys(input, ['mode', 'text', 'assetId', 'timeframe', 'locale', 'draft'])) invalid('Unexpected assistant query fields.')
  if (!modes.has(input.mode) || typeof input.text !== 'string') invalid('Mode and question are required.')
  const text = input.text.trim()
  if (!text || text.length > 1000) invalid('Enter a question of up to 1000 characters.')
  const locale = input.locale ?? 'en'
  if (!['en', 'hi'].includes(locale) || (input.timeframe !== undefined && input.timeframe !== '24h')) invalid('Unsupported language or timeframe.')
  if (input.assetId !== undefined && (typeof input.assetId !== 'string' || !assetPattern.test(input.assetId))) invalid('Invalid asset identity.')
  let action = classify(text)
  let draft
  const typedSwap = /^prepare (?:a )?(?:trade|swap)(?: of)? ((?:0|[1-9]\d*)(?:\.\d+)?) usdc (?:to|for) sol[!.]?$/i.exec(text)
  if (typedSwap) {
    action = 'draft'
    draft = checkDraft({ from: 'USDC', to: 'SOL', amount: typedSwap[1] })
  }
  if (input.draft !== undefined) {
    if (action !== 'draft') invalid('A draft needs an explicit trade preparation request.')
    const supplied = checkDraft(input.draft)
    if (draft && validAmount(draft.amount) !== validAmount(supplied.amount)) invalid('Draft amount differs from the question.')
    draft = supplied
  }
  const result = Object.freeze({ mode: input.mode, text, locale, timeframe: '24h', assetId: input.assetId, draft, action })
  parsedQueries.add(result)
  return result
}
function draftPermission(scope) {
  checkScope(scope)
  if (!['OWNED', 'GUEST'].includes(scope.access)) throw new EveError('ACCESS_DENIED', 'Select your own account to prepare a trade.', 403)
}
export class EveDrafts {
  #items = new Map()
  #limit
  #ttl
  constructor({ limit = 2048, ttlMs = fiveMinutes } = {}) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100000 || !Number.isSafeInteger(ttlMs) || ttlMs <= 0 || ttlMs > fiveMinutes) invalid('Invalid draft limits.')
    this.#limit = limit
    this.#ttl = ttlMs
  }
  create(scope, proposed, now = Date.now()) {
    draftPermission(scope)
    const input = checkDraft(proposed)
    for (const [id, item] of this.#items) {
      if (item.expires <= now) this.#items.delete(id)
    }
    if (this.#items.size >= this.#limit) this.#items.delete(this.#items.keys().next().value)
    const expires = now + this.#ttl
    const draft = Object.freeze({ ...input, id: randomUUID(), mode: scope.mode, accountId: scope.accountId,
      kind: 'SPOT', status: 'DRAFT', amountBaseUnits: validAmount(input.amount), inputMint: usdcMint,
      outputAsset: 'solana:native', expiresAt: new Date(expires).toISOString() })
    this.#items.set(draft.id, { draft, subjectId: scope.subjectId, access: scope.access, expires })
    return draft
  }
  review(id, scope, now = Date.now()) {
    draftPermission(scope)
    const item = this.#items.get(id)
    if (!item || item.expires <= now || item.subjectId !== scope.subjectId || item.access !== scope.access ||
        item.draft.mode !== scope.mode || item.draft.accountId !== scope.accountId) {
      throw new EveError('DRAFT_UNAVAILABLE', 'Trade draft expired or unavailable in this context.', 404)
    }
    return item.draft
  }
  revoke(scope) {
    checkScope(scope)
    for (const [id, item] of this.#items) {
      if (item.subjectId === scope.subjectId && item.draft.accountId === scope.accountId && item.draft.mode === scope.mode) this.#items.delete(id)
    }
  }
}
function timestamp(value, now) {
  const millis = typeof value === 'string' && /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : NaN
  evidence(Number.isFinite(millis) && millis <= now + 1000)
  return millis
}
function scale(value) {
  const [whole, remainder = ''] = value.split('.')
  return BigInt(whole + remainder.padEnd(18, '0'))
}
function formatNumber(value) {
  const whole = value / 10n ** 18n
  const fraction = (value % 10n ** 18n).toString().padStart(18, '0').replace(/0+$/, '')
  return fraction ? whole + '.' + fraction : whole.toString()
}
function output(mode) {
  return { mode, summary: '', facts: [], calculations: [], risks: [], sources: [], asOf: null,
    coverage: 'unavailable', nextActions: [], chartAnnotations: [] }
}
function cite(result, source, now) {
  const age = now - timestamp(source.asOf, now)
  result.sources.push(source)
  result.asOf = source.asOf
  result.coverage = age > fiveMinutes ? 'stale' : 'complete'
}
export function answerEve({ scope, query: input, market, portfolio, fees, drafts, now = Date.now() }) {
  const query = validateEveQuery(input)
  checkScope(scope)
  if (scope.mode !== query.mode) throw new EveError('SCOPE_MISMATCH', 'Selected mode changed. Reopen EVE.', 403)
  if (portfolio) bound(portfolio, scope)
  if (fees) bound(fees, scope)
  const say = (en, hi) => query.locale === 'hi' ? hi : en
  const result = output(scope.mode)
  if (query.action === 'portfolio') {
    if (!portfolio) {
      result.summary = say('Open a funded Demo ledger or a connected portfolio to read its balances.', 'शेष राशि देखने के लिए डेमो खाता या जुड़ा हुआ पोर्टफोलियो खोलें।')
      return result
    }
    evidence(decimal(portfolio.cashUsdc) && Number.isSafeInteger(portfolio.assetCount) && portfolio.assetCount >= 0)
    const unpriced = portfolio.unpricedCount
    evidence(unpriced === undefined || (Number.isSafeInteger(unpriced) && unpriced >= 0 && unpriced <= portfolio.assetCount))
    const sourceId = 'portfolio'
    cite(result, { id: sourceId, label: scope.mode === 'DEMO' ? 'KAIRO Demo ledger' : 'KAIRO portfolio snapshot', asOf: portfolio.asOf }, now)
    result.summary = say(`Your ${scope.mode === 'DEMO' ? 'virtual ' : ''}cash balance was ${portfolio.cashUsdc} USDC at the snapshot time.`, `स्नैपशॉट के समय आपकी ${scope.mode === 'DEMO' ? 'वर्चुअल ' : ''}नकद शेष राशि ${portfolio.cashUsdc} USDC थी।`)
    result.facts.push({ text: say(`Assets recorded: ${portfolio.assetCount}.`, `दर्ज संपत्तियाँ: ${portfolio.assetCount}।`), sourceId })
    if (portfolio.totalUsd != null) {
      evidence(decimal(portfolio.totalUsd))
      result.facts.push({ text: say(`Reported value of priced holdings: USD ${portfolio.totalUsd}.`, `उपलब्ध कीमतों पर होल्डिंग का मूल्य: USD ${portfolio.totalUsd}।`), sourceId })
    }
    if (unpriced === undefined || unpriced > 0 || portfolio.totalUsd == null) {
      if (result.coverage !== 'stale') result.coverage = 'partial'
      result.risks.push(say('The snapshot has incomplete valuation coverage.', 'सभी होल्डिंग का मूल्य उपलब्ध नहीं है।'))
    }
  } else if (query.action === 'market' || query.action === 'stress') {
    if (!query.assetId || !market) {
      result.summary = say('Select an asset with a timestamped market observation.', 'ऐसी संपत्ति चुनें जिसकी बाज़ार कीमत और समय उपलब्ध हो।')
      return result
    }
    evidence(market.assetId === query.assetId && market.source === 'CoinGecko' && /^[A-Za-z0-9.$_-]{1,20}$/.test(market.symbol) && decimal(market.priceUsd))
    const named = /^explain ([a-z0-9-]+) price movement[?!.]?$/i.exec(query.text)
    if (named && ![market.assetId.toLowerCase(), market.symbol.toLowerCase()].includes(named[1].toLowerCase())) {
      result.coverage = 'input_required'
      result.summary = say('Select the asset you named before asking about its price.', 'कीमत पूछने से पहले बताई गई संपत्ति चुनें।')
      return result
    }
    const sourceId = 'market'
    // Build attribution from the validated identity; metadata cannot choose a hyperlink.
    cite(result, { id: sourceId, label: 'CoinGecko', url: `https://www.coingecko.com/en/coins/${market.assetId}`, asOf: market.asOf }, now)
    evidence(market.freshness === undefined || ['fresh', 'stale'].includes(market.freshness))
    if (market.freshness === 'stale') result.coverage = 'stale'
    const symbol = market.symbol.toUpperCase()
    result.summary = say(`${symbol} was USD ${market.priceUsd} at the source timestamp.`, `दिए गए समय पर ${symbol} की कीमत USD ${market.priceUsd} थी।`)
    result.facts.push({ text: say(`Observed price: USD ${market.priceUsd}.`, `दर्ज कीमत: USD ${market.priceUsd}।`), sourceId })
    result.chartAnnotations.push({ value: market.priceUsd, unit: 'USD', label: say('Observed price', 'दर्ज कीमत'), asOf: market.asOf, sourceId })
    if (query.action === 'stress') {
      const reduced = formatNumber(scale(market.priceUsd) * 80n / 100n)
      result.calculations.push({ text: say(`Price after a hypothetical 20% drop: USD ${reduced}.`, `20% की काल्पनिक गिरावट पर कीमत: USD ${reduced}।`), formula: `${market.priceUsd} × 0.80`, sourceId })
      result.risks.push(say('This scenario assumes a fixed 20% fall and excludes fees and liquidity.', 'यह परिदृश्य 20% की गिरावट मानता है। शुल्क और तरलता शामिल नहीं हैं।'))
    } else if (market.change24hPct != null) {
      evidence(typeof market.change24hPct === 'string' && decimal(market.change24hPct.replace(/^-/, '')))
      result.facts.push({ text: say(`24-hour change: ${market.change24hPct}%.`, `24 घंटे का बदलाव: ${market.change24hPct}%।`), sourceId })
    } else if (result.coverage !== 'stale') {
      result.coverage = 'partial'
      result.risks.push(say('24-hour change is unavailable.', '24 घंटे का बदलाव उपलब्ध नहीं है।'))
    }
  } else if (query.action === 'fees') {
    if (!fees || !query.assetId) {
      result.summary = say('Open a current, size-specific quote to see its fees. Network fees pay for processing. Price impact reflects the route and order size.', 'शुल्क देखने के लिए राशि के अनुसार नया कोट खोलें। नेटवर्क शुल्क लेनदेन संसाधित करने के लिए है और मूल्य प्रभाव मार्ग और राशि पर निर्भर करता है।')
      return result
    }
    evidence(fees.assetId === query.assetId && decimal(fees.feeAmount) && ['SOL', 'USDC'].includes(fees.feeUnit) && ['Jupiter', 'Demo ledger'].includes(fees.venue))
    if (fees.venue === 'Demo ledger' && scope.mode !== 'DEMO') throw new EveError('SCOPE_MISMATCH', 'Fee source is scoped to Demo.', 403)
    cite(result, { id: 'quote', label: fees.venue, asOf: fees.asOf }, now)
    const expiry = Date.parse(fees.expiresAt)
    evidence(Number.isFinite(expiry) && expiry >= Date.parse(fees.asOf))
    if (expiry <= now) result.coverage = 'stale'
    result.summary = say(`The quote recorded a fee of ${fees.feeAmount} ${fees.feeUnit}.`, `कोट में दर्ज शुल्क ${fees.feeAmount} ${fees.feeUnit} था।`)
    result.facts.push({ text: say(`Quote expiry: ${fees.expiresAt}.`, `कोट की समाप्ति: ${fees.expiresAt}।`), sourceId: 'quote' })
  } else if (query.action === 'draft') {
    if (scope.access === 'PUBLIC' || scope.access === 'WATCH_ONLY') {
      result.summary = say('Select your own account to prepare a trade for review.', 'ट्रेड समीक्षा के लिए अपना खाता चुनें।')
      result.coverage = 'input_required'
    } else if (!query.draft) {
      result.summary = say('For a USDC to SOL draft, enter “Prepare a swap of 25 USDC to SOL” with your chosen amount.', 'USDC से SOL के लिए अपनी राशि दर्ज करें, जैसे “Prepare a swap of 25 USDC to SOL”।')
      result.coverage = 'input_required'
    } else if (drafts) {
      const draft = drafts.create(scope, query.draft, now)
      result.draft = draft
      result.draftIntentId = draft.id
      result.coverage = 'complete'
      result.summary = say(`${scope.mode} draft prepared for ${draft.amount} USDC to SOL.`, `${scope.mode} ड्राफ्ट तैयार है: ${draft.amount} USDC से SOL।`)
      result.risks.push(say('Open Trade for a fresh quote and review the exact amounts and fees.', 'नए कोट के लिए ट्रेड खोलें और राशि व शुल्क की समीक्षा करें।'))
      result.nextActions.push('REVIEW_DRAFT')
    } else {
      result.summary = say('Trade drafting is currently unavailable.', 'ट्रेड ड्राफ्ट अभी उपलब्ध नहीं है।')
    }
  } else {
    result.coverage = 'input_required'
    result.summary = say('Ask about your portfolio, the selected asset’s price, a 20% price-drop scenario, quote fees, or a USDC to SOL trade draft.', 'अपना पोर्टफोलियो, चुनी गई कीमत, 20% गिरावट, शुल्क या USDC से SOL ड्राफ्ट पूछें।')
    result.nextActions.push('ASK_PORTFOLIO', 'ASK_MARKET')
  }
  if (result.coverage === 'stale') result.risks.push(say('This observation is stale. Refresh the source before making a decision.', 'यह जानकारी पुरानी है। निर्णय लेने से पहले स्रोत अपडेट करें।'))
  return result
}
