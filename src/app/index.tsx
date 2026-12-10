import React, {useState} from 'react'
import {ActivityIndicator, Alert, Pressable, ScrollView, View} from 'react-native'
import {useFonts} from 'expo-font'
import {useRouter} from 'expo-router'
import {useMobileWallet} from '@wallet-ui/react-native-kit'
import {useQuery} from '@tanstack/react-query'
import {SafeAreaView} from 'react-native-safe-area-context'
import {Home} from '../../apps/mobile-ui/Home'
import {Markets,AssetDetail,useMarkets} from '../../apps/mobile-ui/markets'
import {Trade} from '../../apps/mobile-ui/Trade'
import {Protection} from '../../apps/mobile-ui/Protection'
import {PortfolioScreen,WealthScreen} from '../../apps/wealth-ui'
import EveAssistant from '../../apps/eve-ui/EveAssistant'
import {api,demo,errorText,getDemoToken,type Account,type Market,type Mode} from '../../apps/mobile-ui/api'
import {Action,Brand,Design,fonts,Icon,IconButton,Status,T,styles,useColors} from '../../apps/mobile-ui/design'
import type {EveAnswer,EveQuery} from '../../packages/eve/index.mjs'

type Tab='Home'|'Markets'|'Trade'|'Wealth'|'Portfolio'
const tabs=[['Home','home-outline'],['Markets','stats-chart-outline'],['Trade','swap-horizontal-outline'],
  ['Wealth','layers-outline'],['Portfolio','pie-chart-outline']] as const

export default function Kairo() {
  const [loaded]=useFonts(fonts)
  const [mode,setMode]=useState<Mode>('DEMO')
  const [theme,setTheme]=useState<'dark'|'light'>('dark')
  const [tab,setTab]=useState<Tab>('Home')
  const [selected,setSelected]=useState<Market|null>(null)
  const [eve,setEve]=useState(false)
  const [alerts,setAlerts]=useState(false)
  const [watch,setWatch]=useState<string[]>(['solana','usd-coin'])
  const router=useRouter()
  const wallet=useMobileWallet()
  const account=useQuery({queryKey:['demo-account'],queryFn:()=>demo<Account>('account'),enabled:mode==='DEMO',retry:false})
  const markets=useMarkets()
  const live=useQuery({queryKey:['live-overview',wallet.account?.address],enabled:mode==='LIVE'&&!!wallet.account?.address,
    queryFn:({signal})=>api<{assets:{mint:string|null;decimals:number;amountBaseUnits:string}[];observedAt:string;network:'mainnet-beta';source:string}>
      ('/public-wallets/'+wallet.account!.address+'/overview',{signal}),retry:false})
  function switchMode(){setMode(mode==='DEMO'?'LIVE':'DEMO');setSelected(null);setEve(false);setAlerts(false)}
  function navigate(next:Tab){setTab(next);setSelected(null);setAlerts(false)}
  async function ask(query:EveQuery){return api<EveAnswer>('/eve/query',{body:query,...(mode==='DEMO'?{token:await getDemoToken()}:{})})}
  function resetDemo(){
    if(mode!=='DEMO'||!account.data)return
    const epoch=account.data.epoch
    Alert.alert('Reset Demo account?','Your virtual balances and Demo trade history will start over. This does not affect your wallet.',[
      {text:'Cancel',style:'cancel'},
      {text:'Reset Demo',style:'destructive',onPress:()=>{
        void demo('reset',{mode:'DEMO',expectedEpoch:epoch,idempotencyKey:'reset-'+epoch+'-'+Date.now()})
          .then(()=>{void account.refetch()})
          .catch(error=>Alert.alert('Reset failed',errorText(error)))
      }},
    ])
  }
  if(!loaded)return <View style={{flex:1,alignItems:'center',justifyContent:'center'}}><ActivityIndicator/></View>
  return <Design theme={theme}><Content mode={mode} switchMode={switchMode} theme={theme} toggleTheme={()=>setTheme(theme==='dark'?'light':'dark')} tab={tab} navigate={navigate}
    selected={selected} setSelected={setSelected} eve={eve} setEve={setEve} alerts={alerts} setAlerts={setAlerts}
    watch={watch} toggleWatch={id=>setWatch(items=>items.includes(id)?items.filter(item=>item!==id):[...items,id])}
    account={account.data} accountError={account.error?errorText(account.error):undefined} refreshAccount={()=>void account.refetch()}
    markets={markets.data} marketError={markets.error?errorText(markets.error):undefined} refreshMarkets={()=>void markets.refetch()} refreshing={account.isRefetching||markets.isRefetching}
    live={live.data} liveError={live.error?errorText(live.error):undefined} wallet={wallet} ask={ask}
    openTools={()=>router.push('/tools')} onReset={resetDemo}/></Design>
}

type Live={assets:{mint:string|null;decimals:number;amountBaseUnits:string}[];observedAt:string;network:'mainnet-beta';source:string}
type Props={mode:Mode;switchMode:()=>void;theme:'dark'|'light';toggleTheme:()=>void;tab:Tab;navigate:(tab:Tab)=>void;selected:Market|null;setSelected:(market:Market|null)=>void;
  eve:boolean;setEve:(value:boolean)=>void;alerts:boolean;setAlerts:(value:boolean)=>void;watch:string[];toggleWatch:(id:string)=>void;
  account?:Account;accountError?:string;refreshAccount:()=>void;markets?:ReturnType<typeof useMarkets>['data'];marketError?:string;
  refreshMarkets:()=>void;refreshing:boolean;live?:Live;liveError?:string;wallet:ReturnType<typeof useMobileWallet>;
  ask:(query:EveQuery)=>Promise<EveAnswer>;openTools:()=>void;onReset:()=>void}
function Content(p:Props){
  const c=useColors()
  const overview=p.live?{balances:p.live.assets.map(a=>({mint:a.mint??'So11111111111111111111111111111111111111112',decimals:a.decimals,amountBaseUnits:a.amountBaseUnits})),
    asOf:p.live.observedAt,network:p.live.network,source:p.live.source}:undefined
  return <SafeAreaView style={{flex:1,backgroundColor:c.background}} edges={['top','bottom']}>
    <View style={[styles.between,{paddingHorizontal:16,minHeight:56,borderBottomWidth:1,borderBottomColor:c.line}]}>
      <Brand/><View style={styles.row}>
        <Pressable accessibilityRole="button" accessibilityLabel="Switch between Demo and Live" onPress={p.switchMode}
          style={{minHeight:48,paddingHorizontal:10,borderRadius:12,backgroundColor:c.surfaceRaised,justifyContent:'center'}}>
          <T kind="label" color={c.action}>{p.mode==='DEMO'?'Demo':'Live'} ⇄</T></Pressable>
        <IconButton label="Price alerts" name="notifications-outline" onPress={()=>p.setAlerts(true)}/>
        <IconButton label="Ask EVE" name="sparkles-outline" onPress={()=>p.setEve(true)}/>
      </View>
    </View>
    <View style={{flex:1}}>
      {p.eve?<EveAssistant mode={p.mode} theme={p.theme} contextId={p.mode==='DEMO'?(p.account?p.account.id+'/'+p.account.epoch:null):(p.wallet.account?.address??null)}
        assetId={p.selected?.id} assetSymbol={p.selected?.symbol} ask={p.ask} onClose={()=>p.setEve(false)}/>:
      p.alerts?<Protection mode={p.mode} scope={p.account?.id??null} asset={p.selected?.id} onBack={()=>p.setAlerts(false)}/>:
      p.selected?<AssetDetail market={p.selected} watched={p.watch.includes(p.selected.id)} onWatch={()=>p.toggleWatch(p.selected!.id)}
        onBack={()=>p.setSelected(null)} onTrade={()=>p.navigate('Trade')} onEve={()=>p.setEve(true)} canTrade={p.mode==='DEMO'}/>:
      p.tab==='Home'?<Home mode={p.mode} account={p.account} error={p.accountError} live={overview} liveError={p.liveError}
        wallet={{address:p.wallet.account?.address,connect:p.wallet.connect,disconnect:p.wallet.disconnect}}
        feed={p.markets} watch={p.watch} watchError={p.marketError} onWallet={()=>void p.wallet.connect()} onOpen={p.setSelected} onTab={p.navigate}
        onEve={()=>p.setEve(true)} onActivity={p.openTools} onRefresh={()=>{p.refreshAccount();p.refreshMarkets()}} refreshing={p.refreshing}/>:
      p.tab==='Markets'?<Markets onOpen={p.setSelected} watch={p.watch}/>:
      p.tab==='Trade'?<Trade mode={p.mode} account={p.account} accountError={p.accountError} refresh={p.refreshAccount} onChooseDemo={p.switchMode}/>:
      p.tab==='Wealth'?<ScrollView contentContainerStyle={{padding:20}}><WealthScreen mode={p.mode} account={p.account} markets={p.markets}/></ScrollView>:
      <ScrollView contentContainerStyle={{padding:20,gap:16}}><PortfolioScreen mode={p.mode} account={p.account} markets={p.markets}/>
        <Action onPress={p.toggleTheme}>{p.theme==='dark'?'Use light theme':'Use dark theme'}</Action>
        {p.mode==='LIVE'&&<><Action onPress={()=>void p.wallet.connect()}>{p.wallet.account?'Reconnect wallet':'Connect wallet'}</Action>
          <Action onPress={p.openTools}>Wallet signing tools</Action></>}
        {p.mode==='DEMO'&&p.account&&<Action onPress={p.onReset}>Reset Demo account</Action>}
        {p.mode==='DEMO'&&p.accountError&&<Status message={p.accountError} retry={p.refreshAccount}/>}</ScrollView>}
    </View>
    {!p.eve&&!p.alerts&&<View style={{flexDirection:'row',borderTopWidth:1,borderTopColor:c.line,backgroundColor:c.surface}}>
      {tabs.map(([name,icon])=><Pressable key={name} accessibilityRole="tab" accessibilityState={{selected:p.tab===name}}
        onPress={()=>p.navigate(name)} style={{flex:1,minHeight:64,alignItems:'center',justifyContent:'center',gap:3}}>
        <Icon name={icon} color={p.tab===name?c.action:c.muted} size={20}/><T kind="caption" color={p.tab===name?c.action:c.muted} style={{fontSize:11}}>{name}</T>
      </Pressable>)}</View>}
  </SafeAreaView>
}
