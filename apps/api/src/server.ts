import {buildApp} from './app.ts'
import {loadConfig} from './config.ts'

const config=loadConfig()
const {app}=await buildApp(config)
for (const signal of ['SIGINT','SIGTERM'] as const) process.once(signal,async()=>{await app.close()})
await app.listen({port:config.port,host:config.host})
console.log('KAIRO API listening on port '+config.port)
