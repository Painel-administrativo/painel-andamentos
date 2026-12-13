import {z} from 'zod';
export function numeroPortal(v:string){const n=v.replace(/\D/g,'');if(n.length!==20)return null;let resto=0;for(const d of n.slice(0,7)+n.slice(9)+n.slice(7,9))resto=(resto*10+Number(d))%97;return resto===1?n:null;}
export function tribunalPortal(n:string){return ({'819':'TJRJ','402':'TRF2','501':'TRT1','826':'TJSP','821':'TJRS'} as Record<string,string>)[n.slice(13,16)]??null;}
export const solicitarProcesso=z.object({numero:z.string().max(80).transform(v=>numeroPortal(v)).refine(Boolean,'Informe um número CNJ válido.'),identificacao:z.string().trim().max(200).default(''),observacao:z.string().trim().max(2000).default('')}).strict();
export const publicarPortal=z.object({cliente_id:z.string().uuid(),processo_id:z.number().int().positive().safe(),publicacao_id:z.number().int().positive().safe().nullable().optional(),titulo:z.string().trim().min(3).max(200),texto:z.string().trim().min(10).max(30000),conferido:z.literal(true)}).strict();

export const LIMITE_CARTEIRA = 500;
