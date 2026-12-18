import type {Actor} from './tenant-context';
export function permitirOperacaoPortal(actor:Actor|undefined,method:string,path:string){
 if(!actor)return false;
 if(actor.role==='admin')return true;
 if(path==='/api/portal/avisos'||path==='/api/portal/perfil'||path==='/api/portal/chat'||path==='/api/portal/stripe'||path==='/api/portal/publicacoes')return method==='GET'||method==='POST';
 return(method==='GET'&&path==='/api/portal')||(method==='POST'&&path==='/api/portal/solicitacoes');
}
