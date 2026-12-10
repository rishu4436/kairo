import { useEffect, useRef, useState, type ComponentRef } from 'react'
import {
  AccessibilityInfo, ActivityIndicator, Alert, Image, KeyboardAvoidingView, Linking,
  Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useColorScheme,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import type { EveAnswer, EveQuery, Locale, Mode, SpotDraft } from '../../packages/eve/index.mjs'
import tokens from '../../docs/build-package/branding/DESIGN-TOKENS.json'

const character = require('../../docs/build-package/branding/EVE-character.png')
const avatar = require('../../docs/build-package/branding/EVE-avatar.png')
const copy = {
  en: {
    close: 'Close', clear: 'Clear chat', ask: 'Ask EVE', send: 'Send', loading: 'Checking sources…',
    intro: 'What would you like to explore?', sendError: 'EVE could not retrieve this answer. Try again.',
    sourceError: 'This source could not be opened.', scenario: 'Simulate a 20% drop', portfolio: 'Analyze my portfolio',
    price: 'Explain price movement', fees: 'Explain fees', trade: 'Prepare a trade',
    asOf: 'As of', evidence: 'Sources', review: 'Review trade', expired: 'Draft expired',
    stale: 'Stale data', partial: 'Partial coverage', unavailable: 'Data unavailable', question: 'Your question',
  },
  hi: {
    close: 'बंद करें', clear: 'चैट मिटाएँ', ask: 'EVE से पूछें', send: 'भेजें', loading: 'स्रोत देख रही हूँ…',
    intro: 'आप क्या समझना चाहते हैं?', sendError: 'उत्तर प्राप्त नहीं हुआ। फिर कोशिश करें।',
    sourceError: 'स्रोत नहीं खुल सका।', scenario: '20% गिरावट का अनुमान', portfolio: 'मेरा पोर्टफोलियो',
    price: 'कीमत समझाएँ', fees: 'शुल्क समझाएँ', trade: 'ट्रेड तैयार करें',
    asOf: 'समय', evidence: 'स्रोत', review: 'ट्रेड की समीक्षा', expired: 'ड्राफ्ट की अवधि समाप्त',
    stale: 'पुराना डेटा', partial: 'आंशिक जानकारी', unavailable: 'डेटा अनुपलब्ध', question: 'आपका सवाल',
  },
}
export interface EveAssistantProps {
  mode: Mode
  contextId: string | null
  assetId?: string | null
  assetSymbol?: string | null
  contextLabel?: string
  locale?: Locale
  theme?: 'dark' | 'light' | 'system'
  ask: (query: EveQuery) => Promise<EveAnswer>
  onClose: () => void
  onReviewDraft?: (draft: SpotDraft) => void
}
type Turn = { id: number; question: string; answer?: EveAnswer; failed?: boolean }

export default function EveAssistant(props: EveAssistantProps) {
  // A wallet, asset, mode or language switch discards the prior conversation synchronously.
  const key = JSON.stringify([props.mode, props.contextId, props.assetId, props.locale])
  return <Session key={key} {...props} />
}

function Session({ mode, contextLabel, assetId, assetSymbol, locale = 'en', theme = 'system', ask, onClose, onReviewDraft }: EveAssistantProps) {
  const deviceTheme = useColorScheme()
  const isDark = (theme === 'system' ? deviceTheme ?? 'dark' : theme) === 'dark'
  const palette = isDark ? tokens.colors.dark : tokens.colors.light
  const accent = isDark ? tokens.colors.brandActionDark : tokens.colors.brandActionLight
  const t = copy[locale]
  const [text, setText] = useState('')
  const [messages, setMessages] = useState<Turn[]>([])
  const [loading, setLoading] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(true)
  const [now, setNow] = useState(Date.now)
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  const sequence = useRef(0)
  const inFlight = useRef(false)
  useEffect(() => {
    let mounted = true
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted) setReducedMotion(value) }).catch(() => {})
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion)
    return () => {
      mounted = false
      listener.remove()
      sequence.current++
    }
  }, [])
  useEffect(() => {
    const nextExpiry = messages.map(row => Date.parse(row.answer?.draft?.expiresAt ?? ''))
      .filter(expiry => expiry > now).sort((a, b) => a - b)[0]
    if (!nextExpiry) return
    const timer = setTimeout(() => setNow(Date.now()), Math.max(1, nextExpiry - Date.now() + 1))
    return () => clearTimeout(timer)
  }, [messages, now])
  function clearChat() {
    sequence.current++
    inFlight.current = false
    setMessages([])
    setText('')
    setLoading(false)
  }
  async function send(value: string) {
    const question = value.trim()
    if (!question || inFlight.current) return
    inFlight.current = true
    const id = ++sequence.current
    setLoading(true)
    setText('')
    setMessages(rows => [...rows.slice(-39), { id, question }])
    try {
      const answer = await ask({ mode, text: question, assetId: assetId || undefined, timeframe: '24h', locale })
      if (sequence.current !== id) return
      if (answer.mode !== mode) throw new Error('Account context changed.')
      setMessages(rows => rows.map(row => row.id === id ? { ...row, answer } : row))
      setNow(Date.now())
    } catch {
      if (sequence.current !== id) return
      setMessages(rows => rows.map(row => row.id === id ? { ...row, failed: true } : row))
      setText(question)
    } finally {
      if (sequence.current === id) {
        inFlight.current = false
        setLoading(false)
      }
    }
  }
  function actionButton(label: string, onPress: () => void, disabled = false) {
    return <Pressable key={label} accessibilityRole="button" accessibilityState={{ disabled }}
      disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.button, {
        opacity: disabled ? 0.5 : pressed ? 0.75 : 1, backgroundColor: palette.surfaceRaised, borderColor: palette.line,
      }]}>
      <Text style={[styles.label, { color: accent }]}>{label}</Text>
    </Pressable>
  }
  function openSource(url: string) {
    if (!/^https:\/\/www\.coingecko\.com\/en\/coins\/[a-z0-9][a-z0-9-]{0,100}$/.test(url)) return
    void Linking.openURL(url).catch(() => Alert.alert(t.sourceError))
  }
  const assetLabel = assetSymbol || assetId
  return <SafeAreaView style={[styles.fill, { backgroundColor: palette.background }]}>
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.header, { borderColor: palette.line }]}>
        <View style={styles.grow}>
          <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>EVE</Text>
          <Text style={[styles.context, { color: palette.muted }]}>{[mode, contextLabel, assetLabel, assetLabel ? '24h' : null].filter(Boolean).join(' · ')}</Text>
        </View>
        {messages.length > 0 && actionButton(t.clear, clearChat)}
        {actionButton(t.close, onClose)}
      </View>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.thread}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: !reducedMotion && messages.length > 0 })}>
        {messages.length === 0 && <View style={styles.hero}>
          <Image source={character} resizeMode="contain" style={styles.character} accessible={false} />
          <Text style={[styles.heroTitle, { color: palette.text }]}>{t.intro}</Text>
          <View style={styles.suggestions}>
            {[t.portfolio, ...(assetId ? [t.price, t.scenario] : []), t.fees, t.trade].map(label => actionButton(label, () => void send(label)))}
          </View>
        </View>}
        {messages.map(({ id, question, answer, failed }) => <View key={id} style={styles.turn}>
          <View style={[styles.question, { backgroundColor: palette.surfaceRaised }]}>
            <Text accessibilityLabel={t.question + '. ' + question} style={[styles.body, { color: palette.text }]}>{question}</Text>
          </View>
          {answer && <View style={[styles.reply, { backgroundColor: palette.surface, borderColor: palette.line }]}>
            <View style={styles.identity}><Image accessible={false} style={styles.avatar} source={avatar} />
              <Text style={[styles.label, { color: accent }]}>EVE</Text></View>
            <Text selectable style={[styles.body, { color: palette.text }]}>{answer.summary}</Text>
            {(answer.coverage === 'partial' || answer.coverage === 'stale' || answer.coverage === 'unavailable') &&
              <Text style={[styles.caption, { color: palette.muted }]}>{t[answer.coverage]}</Text>}
            {answer.facts.map((fact, i) => <Text key={i} selectable style={[styles.body, { color: palette.text }]}>{fact.text}</Text>)}
            {answer.calculations.map((item, i) => <View key={i} style={[styles.calc, { borderColor: accent }]}>
              <Text selectable style={[styles.body, { color: palette.text }]}>{item.text}</Text>
              <Text selectable style={[styles.caption, { color: palette.muted }]}>{item.formula}</Text></View>)}
            {answer.risks.map((risk, i) => <Text key={i} style={[styles.body, { color: palette.muted }]}>{risk}</Text>)}
            {answer.sources.length > 0 && <Text style={[styles.label, { color: palette.text }]}>{t.evidence}</Text>}
            {answer.sources.map(source => <View key={source.id} style={styles.source}>
              {source.url ? <Pressable accessibilityRole="link" style={styles.sourceLink} onPress={() => openSource(source.url!)}>
                <Text style={[styles.label, { color: accent, textDecorationLine: 'underline' }]}>{source.label}</Text>
              </Pressable> : <Text style={[styles.label, { color: palette.text }]}>{source.label}</Text>}
              <Text style={[styles.caption, { color: palette.muted }]}>{t.asOf} {new Date(source.asOf).toLocaleString(locale === 'hi' ? 'hi-IN' : 'en-US')}</Text>
            </View>)}
            {answer.draft && onReviewDraft && actionButton(Date.parse(answer.draft.expiresAt) <= now ? t.expired : t.review, () => {
              if (answer.draft && answer.draft.mode === mode && Date.parse(answer.draft.expiresAt) > Date.now()) onReviewDraft(answer.draft)
            }, Date.parse(answer.draft.expiresAt) <= now)}
          </View>}
          {failed && <Text accessibilityRole="alert" style={[styles.body, { color: palette.muted }]}>{t.sendError}</Text>}
        </View>)}
        {loading && <View style={styles.identity} accessibilityLiveRegion="polite">
          <ActivityIndicator color={accent} /><Text style={[styles.body, { color: palette.muted }]}>{t.loading}</Text>
        </View>}
      </ScrollView>
      <View style={[styles.composer, { borderColor: palette.line }]}>
        <TextInput style={[styles.input, { color: palette.text, backgroundColor: palette.surface, borderColor: palette.line }]}
          multiline maxLength={1000} accessibilityLabel={t.ask} placeholder={t.ask} placeholderTextColor={palette.muted}
          value={text} onChangeText={setText} />
        {actionButton(t.send, () => void send(text), loading || !text.trim())}
      </View>
    </KeyboardAvoidingView>
  </SafeAreaView>
}
const styles = StyleSheet.create({
  fill: { flex: 1 }, grow: { flex: 1, minWidth: 64 }, header: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', borderBottomWidth: 1, paddingHorizontal: 20, paddingVertical: 8 },
  title: { fontSize: 24, fontWeight: '700' }, context: { fontSize: 13 }, thread: { flexGrow: 1, padding: 20, gap: 18 },
  hero: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: 20 }, character: { height: 130, width: 160 },
  heroTitle: { textAlign: 'center', fontWeight: '600', fontSize: 21 }, suggestions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  button: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderRadius: 12 },
  label: { fontSize: 14, fontWeight: '600' }, body: { fontSize: 15, lineHeight: 22 }, caption: { fontSize: 13, lineHeight: 19 },
  turn: { gap: 10 }, question: { borderRadius: 16, padding: 12, alignSelf: 'flex-end', maxWidth: '90%' },
  reply: { gap: 8, borderRadius: 16, borderWidth: 1, padding: 14 }, identity: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { width: 28, height: 28 }, source: { gap: 2 }, sourceLink: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' },
  calc: { borderLeftWidth: 2, paddingLeft: 10, gap: 3 }, composer: { borderTopWidth: 1, paddingHorizontal: 16, paddingVertical: 8, gap: 8, flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, borderWidth: 1, borderRadius: 12, minHeight: 48, maxHeight: 120, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
})
