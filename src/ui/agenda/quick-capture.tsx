import {useRef,useState} from 'react';
import {Plus,ArrowUpRight} from 'lucide-react';
import {agenda} from '../../app/agenda';
import {useJournal} from '../../app/journal';
import {useAgenda} from './task-editor';
import type {TaskFields} from '../../core/agenda/model';
export function QuickCapture({scheduledDate,draft={}}:{scheduledDate?:string;draft?:Partial<TaskFields>}){
  const [title,setTitle]=useState(''),[busy,setBusy]=useState(false),lock=useRef(false),{commit}=useJournal(),{edit}=useAgenda();
  return <form className="agenda-capture" aria-label="快速新增待办" onSubmit={async e=>{
    e.preventDefault();if(!title.trim()||lock.current)return;lock.current=true;setBusy(true);
    if(await commit(()=>agenda.save({...draft,title,scheduledDate}),'待办已创建。'))setTitle('');
    setBusy(false);lock.current=false;
  }}>
    <Plus size={19} aria-hidden/><input aria-label="快速待办名称" maxLength={120} placeholder="记下一件事，按 Enter 添加…" value={title} onChange={e=>setTitle(e.target.value)} disabled={busy}/>
    <button type="submit" className="button primary" disabled={busy||!title.trim()}>添加待办</button>
    <button type="button" className="icon-button" aria-label="添加详细待办" title="添加详细待办" onClick={()=>{edit({draft:{...draft,title,scheduledDate}});setTitle('');}}><ArrowUpRight size={18}/></button>
  </form>;
}
