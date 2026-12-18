import {createHmac} from 'node:crypto';
const base='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',secret='JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';let x=0,n=0;const bytes=[];
for(const c of secret){x=(x<<5)|base.indexOf(c);n+=5;if(n>=8){n-=8;bytes.push((x>>>n)&255);}}
const slot=Buffer.alloc(8);slot.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
const h=createHmac('sha1',Buffer.from(bytes)).update(slot).digest();console.log(String((h.readUInt32BE(h.at(-1)&15)&0x7fffffff)%1000000).padStart(6,'0'));
