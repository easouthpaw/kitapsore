import {readFileSync,writeFileSync} from 'node:fs'
const html=readFileSync('references/Meninsorem-prototype-v6.html','utf8')
const names=['footer.webp','books.webp']
const data=[...html.matchAll(/data:image\/\w+;base64,([A-Za-z0-9+/=]+)/g)]
if(data.length!==2) throw Error('Expected v6')
data.forEach((m,i)=>writeFileSync('public/'+names[i], Buffer.from(m[1],'base64')))